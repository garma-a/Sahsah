import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes, randomUUID } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { sql, eq } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { is } from "drizzle-orm";
import { DatabaseConnection } from "../../dist/database/connection.js";
import { readDatabaseConfig } from "../../dist/database/config.js";
import { applyMigrations, migrationStatus, migrationsFolder } from "../../dist/database/migrations.js";
import { grantRuntime } from "../../dist/database/permissions.js";
import * as schema from "../../dist/database/schema/index.js";
import { cleanSignIn } from "../../dist/gameplay/maintenance/queries.js";
import { cluster, exec } from "./cluster.mjs";

// The checked-in journal is the source of truth for how many migrations exist.
const migrationCount = JSON.parse(
  await readFile(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8"),
).entries.length;

function config(url, extra = {}) {
  return readDatabaseConfig({ NODE_ENV: "test", DATABASE_URL: url, DATABASE_POOL_MAX: "1", ...extra });
}

test("database configuration is explicit, bounded and secret-safe", () => {
  assert.equal(readDatabaseConfig({ NODE_ENV: "test" }), undefined);
  assert.throws(() => readDatabaseConfig({ NODE_ENV: "production" }), /required in production/);
  for (const url of [" ", "https://secret:password@host/database", "postgresql://host/db", "postgresql://user@host/"]) {
    assert.throws(() => config(url), (error) => !error.message.includes("secret") && /PostgreSQL URL/.test(error.message));
  }
  for (const setting of ["0", "-1", "21", "Infinity", "1.5"]) {
    assert.throws(() => config("postgresql://app@localhost/test", { DATABASE_POOL_MAX: setting }), /integer between/);
  }
});

test("PostgreSQL 18 migrations, runtime permissions and transactions", { timeout: 180000 }, async (t) => {
  const pg = await cluster(t);
  const owner = await pg.database("sahsah_application");
  t.after(() => owner.end());
  const runtime = await pg.connect("sahsah_app", "sahsah_application");
  t.after(() => runtime.end());
  const database = new DatabaseConnection(config(pg.url()));
  t.after(() => database.close());
  await database.initialize();

  await t.test("sign-in maintenance uses the restricted role and redacts old challenges in batches", async () => {
    const account = randomUUID();
    await owner.query("INSERT INTO accounts(id,display_name,phone_e164,phone_verified_at) VALUES($1,'Retention Test','+201020000000',now())", [account]);
    const add = async (id, days, purpose, consumed) => {
      await owner.query(`INSERT INTO phone_verification_challenges
         (id,account_id,phone_e164,purpose,otp_mac,mac_key_version,created_at,expires_at,
          verified_at,consumed_at,provider_message_id)
         VALUES($1,$2,'+201020000000',$3,$4,1,now()-interval '35 days',
           now()-make_interval(days=>$5), CASE WHEN $6 THEN now()-interval '31 days' END,
           CASE WHEN $6 THEN now()-interval '31 days' END,'wamid.mock')`,
        [id, account, purpose, randomBytes(32), days, consumed]);
    };
    const expired = randomUUID(), consumed = randomUUID(), recent = randomUUID(), change = randomUUID();
    await add(expired, 31, "sign_in", false);
    await add(consumed, 29, "sign_in", true);
    await add(recent, 29, "sign_in", false);
    await add(change, 31, "phone_change_new", false);
    const receipt = randomUUID();
    await runtime.query(`INSERT INTO sign_in_receipts (operation_id,request_mac,mac_key_version,result,expires_at)
      VALUES($1,$2,1,'{}',now()-interval '1 day')`, [receipt, randomBytes(32)]);

    await database.transaction(cleanSignIn);
    const { rows } = await runtime.query(`SELECT id, phone_e164, otp_mac, provider_message_id, redacted_at
      FROM phone_verification_challenges WHERE id=ANY($1)`, [[expired,consumed,recent,change]]);
    assert.equal(rows.length, 4);
    for (const row of rows) {
      const redacted = [expired, consumed].includes(row.id);
      assert.equal(Boolean(row.redacted_at), redacted);
      assert.equal(row.phone_e164, redacted ? null : "+201020000000");
      assert.equal(row.otp_mac?.length, redacted ? undefined : 32);
      assert.equal(row.provider_message_id, redacted ? null : "wamid.mock");
    }
    assert.equal((await runtime.query("SELECT 1 FROM sign_in_receipts WHERE operation_id=$1", [receipt])).rowCount, 0);
  });

  await t.test(
      "gameplay process handoff drains transactions and fences work after lease loss",
      async () => {
        const setup = async () => {
          const db = new DatabaseConnection(
            config(pg.url(), { DATABASE_POOL_MAX: "3" }),
          );
          await db.initialize();
          return db;
        };
        const first = await setup(),
          next = await setup();
        let release = () => {};
        let work;
        try {
          assert.equal(await first.claimGameplayProcess(), true);
          let started;
          const began = new Promise((r) => {
            started = r;
          });
          const barrier = new Promise((r) => {
            release = r;
          });
          work = first.transaction(async (db) => {
            started();
            await barrier;
            await db.execute(sql`SELECT 1`);
          });
          await began;
          const closing = first.close();
          assert.equal(
            await next.claimGameplayProcess(),
            false,
            "replacement admitted while graceful old work was active",
          );
          release();
          await work;
          await closing;
          assert.equal(await next.claimGameplayProcess(), true);
        } finally {
          release();
          await work?.catch(() => {});
          await first.close();
          await next.close();
        }

        const old = await setup(),
          replacement = await setup();
        let finish = () => {};
        let pending;
        try {
          assert.equal(await old.claimGameplayProcess(), true);
          let started;
          const began = new Promise((r) => {
            started = r;
          });
          const barrier = new Promise((r) => {
            finish = r;
          });
          const category = randomUUID();
          pending = old.transaction(async (db) => {
            started();
            await barrier;
            await db
              .insert(schema.categories)
              .values({ id: category, nameAr: "Must roll back" });
          });
          pending.catch(() => {});
          await began;
          const lease = (
            await owner.query(
              "SELECT pid FROM pg_locks WHERE locktype='advisory' AND classid=1935763505 AND objid=1 AND objsubid=2 AND granted",
            )
          ).rows[0];
          await runtime.query("SELECT pg_terminate_backend($1)", [lease.pid]);
          // Termination is asynchronous: a claim made before the old session
          // has released its lease is correctly refused rather than queued.
          while (
            (
              await owner.query(
                "SELECT 1 FROM pg_locks WHERE locktype='advisory' AND classid=1935763505 AND objid=1 AND objsubid=2 AND granted",
              )
            ).rows.length
          )
            await new Promise((r) => setTimeout(r, 5));
          const admission = replacement.claimGameplayProcess();
          const deadline = Date.now() + 5000;
          while (
            !(
              await owner.query(
                "SELECT EXISTS(SELECT 1 FROM pg_locks WHERE locktype='advisory' AND classid=1935763505 AND objid=2 AND NOT granted) AS waiting",
              )
            ).rows[0].waiting
          ) {
            assert.ok(
              Date.now() < deadline,
              "replacement did not wait for old writers",
            );
            await new Promise((r) => setTimeout(r, 5));
          }
          finish();
          await assert.rejects(pending, /lease was lost|lease was replaced/);
          assert.equal(await admission, true);
          assert.equal(
            (
              await owner.query(
                "SELECT count(*)::int AS n FROM categories WHERE id=$1",
                [category],
              )
            ).rows[0].n,
            0,
          );
        } finally {
          finish();
          await pending?.catch(() => {});
          await old.close();
          await replacement.close();
        }
      },
    );


  await t.test("fresh and repeat migrations preserve the complete schema", async () => {
    assert.equal((await migrationStatus(owner)).filter((entry) => entry.applied).length, migrationCount);
    await applyMigrations(owner);
    const { rows: [counts] } = await owner.query(`SELECT
      (SELECT count(*)::int FROM pg_tables WHERE schemaname='public') AS tables,
      (SELECT count(*)::int FROM pg_type WHERE typnamespace='public'::regnamespace AND typtype='e') AS enums,
      (SELECT count(*)::int FROM pg_constraint WHERE connamespace='public'::regnamespace AND contype='f') AS foreign_keys,
      (SELECT count(*)::int FROM pg_constraint WHERE connamespace='public'::regnamespace AND contype='c') AS checks,
      (SELECT count(*)::int FROM pg_indexes WHERE schemaname='public') AS indexes,
      (SELECT count(*)::int FROM pg_index i JOIN pg_class c ON c.oid=i.indrelid
        WHERE c.relnamespace='public'::regnamespace AND indpred IS NOT NULL) AS partial_indexes`);
    assert.deepEqual(counts, { tables: 53, enums: 37, foreign_keys: 120, checks: 357, indexes: 224, partial_indexes: 38 });
    const tables = Object.values(schema).filter((entry) => is(entry, PgTable)).map(getTableConfig).filter((table) => !table.schema || table.schema === "public");
    assert.equal(tables.length, counts.tables);
    assert.equal(tables.flatMap((table) => table.columns).length, 655);
    const { rows: [contactPhone] } = await owner.query("SELECT is_nullable, data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='contact_submissions' AND column_name='phone'");
    assert.deepEqual(contactPhone, { is_nullable: "YES", data_type: "text" });
    assert.equal(tables.flatMap((table) => table.foreignKeys).length, counts.foreign_keys);
    assert.equal(tables.flatMap((table) => table.checks).length, counts.checks);
    assert.equal((await owner.query("SELECT count(*)::int AS count FROM pg_constraint WHERE connamespace='public'::regnamespace AND contype='f' AND condeferrable AND NOT condeferred")).rows[0].count, 95);
    assert.equal((await owner.query("SELECT count(*)::int AS count FROM pg_proc WHERE pronamespace='sahsah_internal'::regnamespace AND prosecdef AND proconfig @> ARRAY['search_path=pg_catalog, public, pg_temp']")).rows[0].count, 37);
    assert.equal((await owner.query("SELECT count(*)::int AS count FROM shop_settings")).rows[0].count, 0);
    await assert.rejects(runtime.query("INSERT INTO shop_settings(id) VALUES (1)"), /gift_discount_bps/);
  });

  await t.test("international phone constraints upgrade existing Egyptian rows and enforce E.164 shape", async () => {
    const name = "sahsah_phone_upgrade";
    const target = await pg.database(name, false);
    t.after(() => target.end());
    const previous = await mkdtemp(path.join(tmpdir(), "sahsah-phone-upgrade-"));
    try {
      await cp(migrationsFolder, previous, { recursive: true });
      const journalPath = path.join(previous, "meta", "_journal.json");
      const journal = JSON.parse(await readFile(journalPath, "utf8"));
      journal.entries = journal.entries.filter(({ idx }) => idx < 15);
      await writeFile(journalPath, JSON.stringify(journal));
      await applyMigrations(target, previous);
    } finally {
      await rm(previous, { recursive: true, force: true });
    }

    const buyer = randomUUID();
    const egyptian = "+201000000001";
    const insertAccount = (id, phone) => target.query(`INSERT INTO accounts
      (id, display_name, phone_e164, phone_verified_at) VALUES ($1, 'Player', $2, now()) RETURNING phone_e164`, [id, phone]);
    const insertChallenge = (phone) => target.query(`INSERT INTO phone_verification_challenges
      (id, phone_e164, purpose, otp_mac, mac_key_version, created_at, expires_at)
      VALUES ($1, $2, 'sign_in', $3, 1, now(), now() + interval '5 minutes')`, [randomUUID(), phone, randomBytes(32)]);
    const insertGift = (phone) => target.query(`INSERT INTO token_orders
      (id, buyer_account_id, order_kind, token_quantity, currency, pricing_version,
       base_unit_price_minor, quantity_discount_bps, list_subtotal_minor, quantity_discount_minor,
       offer_subtotal_minor, additional_discount_kind, additional_discount_bps, additional_discount_minor,
       total_minor, idempotency_key, request_digest, recipient_phone_e164)
      VALUES ($1, $2, 'gift', 1, 'EGP', 1, 10000, 0, 10000, 0, 10000, 'none', 0, 0, 10000, $3, $4, $5)`,
    [randomUUID(), buyer, randomUUID(), randomBytes(32), phone]);
    await insertAccount(buyer, egyptian);
    await insertChallenge(egyptian);
    await insertGift(egyptian);

    const international = "+966501234567";
    await assert.rejects(insertAccount(randomUUID(), international), { code: "23514", constraint: "accounts_egypt_e164_shape" });
    await applyMigrations(target);
    assert.deepEqual((await target.query("SELECT phone_e164, token_balance FROM accounts WHERE id=$1", [buyer])).rows[0], {
      phone_e164: egyptian, token_balance: 0,
    });
    assert.equal((await target.query("SELECT 1 FROM welcome_grants")).rowCount, 0);
    assert.equal((await insertAccount(randomUUID(), international)).rows[0].phone_e164, international);
    await insertChallenge(international);
    await insertGift(international);

    const malformed = "966501234567";
    await assert.rejects(insertAccount(randomUUID(), malformed), { code: "23514", constraint: "accounts_e164_shape" });
    await assert.rejects(insertChallenge(malformed), { code: "23514", constraint: "phone_verification_challenges_e164_shape" });
    await assert.rejects(insertGift(malformed), { code: "23514", constraint: "token_orders_gift_fields" });
  });

  await t.test("editable bundles migrate existing defaults and enforce bounded quantities and prices", async () => {
    const target = await pg.database("sahsah_bundle_upgrade", false);
    t.after(() => target.end());
    const previous = await mkdtemp(path.join(tmpdir(), "sahsah-bundle-upgrade-"));
    try {
      await cp(migrationsFolder, previous, { recursive: true });
      const journalPath = path.join(previous, "meta", "_journal.json");
      const journal = JSON.parse(await readFile(journalPath, "utf8"));
      journal.entries = journal.entries.filter(({ idx }) => idx < 24);
      await writeFile(journalPath, JSON.stringify(journal));
      await applyMigrations(target, previous);
    } finally {
      await rm(previous, { recursive: true, force: true });
    }

    const legacy = (await target.query("INSERT INTO shop_settings(gift_discount_bps) VALUES (1000) RETURNING bundles")).rows[0].bundles;
    const setBundles = (bundles) => target.query("UPDATE shop_settings SET bundles=$1 RETURNING bundles", [JSON.stringify(bundles)]);
    const bundle = { quantity: 7, price_minor: 49999, is_active: true, display_order: 0 };
    await assert.rejects(setBundles([bundle]), { code: "23514", constraint: "shop_settings_fixed_bundles" });
    const promo = (quantity) => target.query(`INSERT INTO promotions
      (id, trigger, code, discount_bps, eligible_bundle_quantity, starts_at, ends_at, per_buyer_limit)
      VALUES ($1, 'code', $2, 5000, $3, now(), now()+interval '1 day', 1)`,
    [randomUUID(), `BUNDLE${quantity}`, quantity]);
    await promo(5);
    await assert.rejects(promo(7), { code: "23514", constraint: "promotions_fixed_bundle" });

    const buyer = randomUUID();
    await target.query("INSERT INTO accounts(id, display_name, phone_e164, phone_verified_at) VALUES ($1, 'Bundle buyer', '+201000000007', now())", [buyer]);
    const insertOrder = (subtotal, tier, usesBundlePrice) => {
      const hasPriceSource = usesBundlePrice !== undefined;
      const bps = tier === null ? 0 : 1000;
      const reduction = Math.round(subtotal * bps / 10000);
      return target.query(`INSERT INTO token_orders
        (id, buyer_account_id, beneficiary_account_id, order_kind, token_quantity, currency, pricing_version,
         base_unit_price_minor, price_tier_minimum_quantity, list_subtotal_minor, quantity_discount_bps,
         quantity_discount_minor, offer_subtotal_minor, additional_discount_kind, additional_discount_bps,
         additional_discount_minor, total_minor, idempotency_key, request_digest${hasPriceSource ? ", uses_bundle_price" : ""})
        VALUES (gen_random_uuid(), $1, $1, 'personal', 7, 'EGP', 1,
         10000, $2, $3, $4, $5, $6, 'none', 0, 0, $6, gen_random_uuid(), $7${hasPriceSource ? ", $8" : ""})
        RETURNING id`, [buyer, tier, subtotal, bps, reduction, subtotal - reduction, randomBytes(32),
        ...(hasPriceSource ? [usesBundlePrice] : [])]);
    };
    const legacyOrder = (await insertOrder(70000, 5)).rows[0].id;
    await applyMigrations(target);
    assert.equal((await target.query("SELECT uses_bundle_price FROM token_orders WHERE id=$1", [legacyOrder])).rows[0].uses_bundle_price, false);
    assert.deepEqual((await target.query("SELECT bundles FROM shop_settings")).rows[0].bundles, legacy);
    assert.equal((await target.query("SELECT eligible_bundle_quantity FROM promotions WHERE code='BUNDLE5'")).rows[0].eligible_bundle_quantity, 5);
    assert.deepEqual((await setBundles([bundle])).rows[0].bundles, [bundle]);
    await setBundles(Array.from({ length: 8 }, (_, i) => ({ ...bundle, quantity: i + 1, display_order: i })));
    for (const bundles of [
      [], {}, Array(9).fill(bundle), [null], [{}],
      [{ ...bundle, quantity: 21 }], [{ ...bundle, quantity: 7.5 }],
      [{ ...bundle, price_minor: 0 }], [{ ...bundle, price_minor: null }],
      [{ ...bundle, is_active: "true" }], [{ ...bundle, display_order: 8 }],
    ]) await assert.rejects(setBundles(bundles), { code: "23514", constraint: "shop_settings_bundles" });
    await promo(7);
    await promo(20);
    for (const quantity of [0, 21]) {
      await assert.rejects(promo(quantity), { code: "23514", constraint: "promotions_bundle_quantity" });
    }
    const unitOrder = (await insertOrder(70000, null, false)).rows[0].id;
    await insertOrder(49999, null, true);
    await assert.rejects(insertOrder(49999, null, false), { code: "23514", constraint: "token_orders_list_total" });
    await assert.rejects(insertOrder(49999, 5, true), { code: "23514", constraint: "token_orders_list_total" });
    await assert.rejects(insertOrder(-1, null, true), { code: "23514", constraint: "token_orders_list_total" });
    await assert.rejects(target.query("UPDATE token_orders SET uses_bundle_price=true WHERE id=$1", [unitOrder]),
      /accepted order price source is immutable/);
  });

  await t.test("promo poster Franco constraints enforce trimmed bounds and roll back without losing Arabic text", async () => {
    const target = await pg.database("sahsah_poster_franco");
    t.after(() => target.end());
    const staff = randomUUID(), image = randomUUID(), poster = randomUUID();
    await target.query("INSERT INTO staff_accounts(id,role,normalized_email,password_hash) VALUES($1,'editor','poster@example.invalid','fixture')", [staff]);
    await target.query(`INSERT INTO media_assets(id,media_kind,storage_provider,storage_namespace,storage_key,uploaded_by_staff_id)
      VALUES($1,'image','local','test','poster.png',$2)`, [image, staff]);
    await target.query("INSERT INTO promo_posters(id,image_asset_id,title,body) VALUES($1,$2,'عنوان','نص')", [poster, image]);

    const constraint = { code: "23514", constraint: "promo_posters_franco_bounds" };
    await assert.rejects(target.query("UPDATE promo_posters SET link_label_franco='El3ab' WHERE id=$1", [poster]), constraint);
    await target.query("UPDATE promo_posters SET link_label='العب', link_url='/faq' WHERE id=$1", [poster]);
    for (const [column, max] of [["title_franco", 120], ["body_franco", 240], ["tag_franco", 40], ["link_label_franco", 60]]) {
      const set = (value) => target.query(`UPDATE promo_posters SET ${column}=$2 WHERE id=$1`, [poster, value]);
      await assert.rejects(set("   "), constraint);
      await assert.rejects(set("x".repeat(max + 1)), constraint);
      await set(`  ${"x".repeat(max)}  `);
    }

    const rollback = await readFile(path.join(migrationsFolder, "rollback/0026_promo_poster_franco.sql"), "utf8");
    await target.query(rollback);
    assert.deepEqual((await migrationStatus(target)).filter(({ applied }) => !applied).map(({ name }) => name), ["0026_promo_poster_franco"]);
    await assert.rejects(target.query(rollback), /0026 must be the last applied migration/);
    await target.query("ROLLBACK");
    await assert.rejects(target.query("SELECT title_franco FROM promo_posters"), { code: "42703" });

    const relationFile = async () => (await target.query("SELECT pg_relation_filenode('promo_posters') AS filenode")).rows[0].filenode;
    const before = await relationFile();
    await applyMigrations(target);
    assert.equal(await relationFile(), before, "adding Franco fields does not rewrite the table");
    assert.deepEqual((await target.query(`SELECT title, body, link_label, link_url, title_franco, body_franco, tag_franco, link_label_franco
      FROM promo_posters WHERE id=$1`, [poster])).rows, [{
      title: "عنوان", body: "نص", link_label: "العب", link_url: "/faq",
      title_franco: null, body_franco: null, tag_franco: null, link_label_franco: null,
    }]);
  });

  await t.test("the runtime role cannot own, alter, truncate or bypass the financial guards", async () => {
    await assert.rejects(grantRuntime(owner, "sahsah_owner"), /migration ownership/);
    for (const statement of [
      "UPDATE accounts SET token_balance=9", "UPDATE accounts SET token_balance_updated_at=now()",
      "UPDATE token_ledger_entries SET amount=9", "DELETE FROM token_ledger_entries",
      "UPDATE welcome_grants SET phone_fingerprint=sha256('changed'::bytea)", "DELETE FROM welcome_grants",
      "UPDATE staff_audit_events SET reason='changed'", "UPDATE pack_preview_grants SET expires_at=now()",
      "TRUNCATE accounts CASCADE",
      "ALTER TABLE accounts DISABLE TRIGGER ALL", "CREATE TABLE public.unauthorized(id int)",
      "SELECT sahsah_internal.invalidate_deletion_checkpoint(NULL)",
      "SET session_replication_role=replica", "SET ROLE sahsah_owner",
      "DELETE FROM drizzle.__drizzle_migrations",
    ]) await assert.rejects(runtime.query(statement), (error) => error.code === "42501", statement);
    const unsafe = new DatabaseConnection(config(pg.url("sahsah_owner")));
    try { await assert.rejects(unsafe.initialize(), /restricted runtime role/); }
    finally { await unsafe.close(); }
  });

  await t.test("welcome credits require a unique phone fingerprint and one matching one-token credit", async () => {
    const account = randomUUID(), other = randomUUID();
    await runtime.query(`INSERT INTO accounts(id,display_name,phone_e164,phone_verified_at)
      VALUES($1,'Welcome player','+201090000001',now()),($2,'Other player','+201090000002',now())`, [account, other]);
    const fingerprint = randomBytes(32);
    const grant = (id) => runtime.query(`INSERT INTO welcome_grants(account_id,phone_fingerprint,phone_fingerprint_key_version)
      VALUES($1,$2,1)`, [id, fingerprint]);
    const credit = (id, source, amount) => runtime.query(`INSERT INTO token_ledger_entries
      (id,account_id,entry_kind,amount,idempotency_key,welcome_grant_account_id)
      VALUES($1,$2,'credit',$3,$4,$5)`, [randomUUID(), id, amount, randomUUID(), source]);

    await assert.rejects(credit(account, account, 1), { code: "23503" });
    await grant(account);
    await assert.rejects(grant(other), { code: "23505", constraint: "welcome_grants_phone_fingerprint" });
    await assert.rejects(credit(other, account, 1), { code: "23514", constraint: "token_ledger_entries_welcome_source" });
    await assert.rejects(credit(account, account, 2), { code: "23514", constraint: "token_ledger_entries_welcome_source" });
    await credit(account, account, 1);
    await assert.rejects(credit(account, account, 1), { code: "23505", constraint: "token_ledger_entries_welcome_grant" });
    const balance = await runtime.query("SELECT token_balance FROM accounts WHERE id=$1", [account]);
    assert.equal(balance.rows[0].token_balance, 1);
  });

  await t.test("all 68 SQL integrity cases and six races run against actual migrations as the runtime role", async () => {
    const { stdout, stderr } = await exec("python3", ["tests/database/reference-fixtures.py", pg.root], { timeout: 90000, maxBuffer: 2 ** 20 });
    assert.equal(stderr, "");
    const result = JSON.parse(stdout.trim().split("\n").at(-1));
    assert.equal(result.passed, 68);
    assert.equal(result.role, "sahsah_app");
    t.diagnostic("68 migrated-schema reference cases passed, including 6 independent-connection races.");
  });

  const account = randomUUID();
  const staff = randomUUID();
  const phone = "+201055550001";
  const grant = async (db, amount = 2, staffId = staff) => {
    const audit = randomUUID();
    await db.insert(schema.staffAuditEvents).values({ id: audit, staffAccountId: staffId, actionCode: "token_grant", targetKind: "account", targetKey: account, requestKey: randomUUID(), reason: "Synthetic integration grant" });
    await db.insert(schema.tokenLedgerEntries).values({ id: randomUUID(), accountId: account, entryKind: "credit", amount, idempotencyKey: randomUUID(), staffAuditEventId: audit, reasonText: "Synthetic integration grant" });
  };
  await t.test("typed sourced grants commit once and the insert trigger projects the balance", async () => {
    await database.transaction(async (db) => {
      await db.insert(schema.staffAccounts).values({ id: staff, role: "admin", normalizedEmail: "node-test@example.invalid", passwordHash: "synthetic-not-a-real-password" });
      await db.insert(schema.accounts).values({ id: account, displayName: "Synthetic player", phoneE164: phone, phoneVerifiedAt: sql`now()` });
      await grant(db);
    });
    assert.equal((await database.db.select().from(schema.accounts).where(eq(schema.accounts.id, account)))[0].tokenBalance, 2);
    await database.transaction(async (db) => {
      await db.update(schema.staffAccounts).set({ isActive: false }).where(eq(schema.staffAccounts.id, staff));
    });
    await assert.rejects(database.transaction((db) => grant(db)), /query/i);
    assert.equal((await runtime.query("SELECT token_balance FROM accounts WHERE id=$1", [account])).rows[0].token_balance, 2);
  });

  await t.test("statement and deferred COMMIT failures roll back and release a one-connection pool", async () => {
    await assert.rejects(database.transaction(async (db) => {
      await db.insert(schema.categories).values({ id: randomUUID(), nameAr: "اختبار" });
      await db.execute(sql`SELECT 1/0`);
    }));
    const id = randomUUID();
    await assert.rejects(database.transaction(async (db) => {
      await db.insert(schema.categories).values({ id, nameAr: "اختبار" });
      await db.update(schema.accounts).set({ state: "deleted", deletedAt: sql`clock_timestamp()`, displayName: null, phoneE164: null, phoneVerifiedAt: null }).where(eq(schema.accounts.id, account));
      // Use a fresh zero-bank account so the failure is deferred consent, not a row CHECK.
    }));
    const zero = randomUUID();
    await database.transaction((db) => db.insert(schema.accounts).values({ id: zero, displayName: "Zero", phoneE164: "+201055550002", phoneVerifiedAt: sql`now()` }));
    await assert.rejects(database.transaction((db) => db.update(schema.accounts).set({ state: "deleted", deletedAt: sql`clock_timestamp()`, displayName: null, phoneE164: null, phoneVerifiedAt: null }).where(eq(schema.accounts.id, zero))), /completed consent workflow/);
    assert.equal((await runtime.query("SELECT state FROM accounts WHERE id=$1", [zero])).rows[0].state, "active");
    assert.equal((await runtime.query("SELECT count(*)::int AS count FROM categories WHERE id=$1", [id])).rows[0].count, 0);
    await assert.rejects(database.transaction(async (db) => {
      try { await db.execute(sql`SELECT 1/0`); } catch { /* Simulate a caller swallowing an error. */ }
    }), /rolled back/);
    assert.equal(await database.ready(), true);
  });

  await t.test("bigint, numeric, bytea and timestamptz round-trip without losing precision", async () => {
    const pack = randomUUID(), category = randomUUID(), challenge = randomUUID();
    const hash = randomBytes(32);
    await database.transaction(async (db) => {
      await db.insert(schema.categories).values({ id: category, nameAr: "اختبار" });
      await db.insert(schema.questionPacks).values({ id: pack, categoryId: category, packNumber: 1, contentRevision: 9007199254740993n });
      await db.insert(schema.phoneVerificationChallenges).values({ id: challenge, accountId: account, phoneE164: phone, purpose: "sign_in", otpMac: hash, macKeyVersion: 1, createdAt: "2026-01-01T00:00:00.123456Z", expiresAt: "2026-01-01T00:05:00.123456Z" });
    });
    assert.equal((await database.db.select().from(schema.questionPacks).where(eq(schema.questionPacks.id, pack)))[0].contentRevision, 9007199254740993n);
    const proof = (await database.db.select().from(schema.phoneVerificationChallenges).where(eq(schema.phoneVerificationChallenges.id, challenge)))[0];
    assert.deepEqual(proof.otpMac, hash);
    assert.match(proof.createdAt, /\.123456/);
    const result = await database.db.execute(sql`SELECT '99999999999999.123456'::numeric(20,6) AS amount`);
    assert.equal(result.rows[0].amount, "99999999999999.123456");
  });

  await t.test("Nest readiness uses the migrated runtime database and shutdown closes its pool", async () => {
    const previous = { DATABASE_URL: process.env.DATABASE_URL, NODE_ENV: process.env.NODE_ENV, ADMIN_ENABLED: process.env.ADMIN_ENABLED };
    process.env.DATABASE_URL = pg.url(); process.env.NODE_ENV = "test"; process.env.ADMIN_ENABLED = "false";
    const { createApplication } = await import("../../dist/application.js");
    let app;
    try {
      app = await createApplication(); await app.listen(0, "127.0.0.1");
      const response = await fetch(`${await app.getUrl()}/api/health/ready`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { status: "ok", database: "ready" });
    } finally {
      await app?.close();
      for (const [key, value] of Object.entries(previous)) value === undefined ? delete process.env[key] : process.env[key] = value;
    }
  });

  await t.test("unreachable or unmigrated databases fail initialization without applying DDL", async () => {
    const emptyOwner = await pg.database("sahsah_empty", false);
    try {
      const empty = new DatabaseConnection(config(pg.url("sahsah_owner", "sahsah_empty")));
      try { await assert.rejects(empty.initialize(), /schema is incomplete/); }
      finally { await empty.close(); }
      assert.equal((await emptyOwner.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname='public'")).rows[0].count, 0);
    } finally { await emptyOwner.end(); }
    const unavailable = new DatabaseConnection(config("postgresql://app@localhost/db?host=%2Ftmp%2Fsahsah-nonexistent-socket", { DATABASE_CONNECT_TIMEOUT_MS: "200" }));
    try { await assert.rejects(unavailable.initialize()); assert.equal(await unavailable.ready(), false); }
    finally { await unavailable.close(); }
  });

  await t.test("changed applied migration content is rejected", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "sahsah-migration-tamper-"));
    try {
      await cp(migrationsFolder, folder, { recursive: true });
      const file = path.join(folder, "0000_sahsah_schema.sql");
      await writeFile(file, `${await readFile(file, "utf8")}\n-- changed after application\n`);
      await assert.rejects(applyMigrations(owner, folder), /differ from checked-in history/);
      assert.equal((await migrationStatus(owner)).every((entry) => entry.applied), true);
    } finally { await rm(folder, { recursive: true, force: true }); }
  });

  await t.test("a failed migration batch leaves no partially initialized domain schema", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "sahsah-migration-failure-"));
    const target = await pg.database("sahsah_failure", false);
    try {
      await cp(migrationsFolder, folder, { recursive: true });
      const file = path.join(folder, "0001_postgresql_integrity.sql");
      await writeFile(file, `${await readFile(file, "utf8")}\nSELECT 1/0;\n`);
      await assert.rejects(applyMigrations(target, folder));
      assert.equal((await target.query("SELECT count(*)::int AS count FROM pg_tables WHERE schemaname='public'")).rows[0].count, 0);
      assert.equal((await migrationStatus(target)).every((entry) => !entry.applied), true);
      await applyMigrations(target);
      assert.equal((await migrationStatus(target)).every((entry) => entry.applied), true);
    } finally { await target.end(); await rm(folder, { recursive: true, force: true }); }
  });

  await t.test("competing migrators coordinate on the same history", async () => {
    const first = await pg.database("sahsah_concurrent_migrations", false);
    const second = await pg.connect("sahsah_owner", "sahsah_concurrent_migrations");
    try {
      await Promise.all([applyMigrations(first), applyMigrations(second)]);
      assert.equal((await migrationStatus(first)).filter((entry) => entry.applied).length, migrationCount);
    } finally { await first.end(); await second.end(); }
  });
});
