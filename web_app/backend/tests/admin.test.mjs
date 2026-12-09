import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { test } from "node:test";
import { createAdminApplication } from "../dist/admin/app.js";
import { readAdminConfig } from "../dist/admin/config.js";
import { cluster } from "./database/cluster.mjs";
import { gameplayFixture } from "./gameplay/fixture.mjs";

const SECRET = "test-only-session-secret-with-at-least-32-characters";
const BOOTSTRAP = { email: "owner@example.test", password: "owner-password-123" };

test("staff pack previews require an explicit HTTPS website origin in production", () => {
  const env = { DATABASE_URL: "postgresql://sahsah_app@localhost/test", ADMIN_SESSION_SECRET: SECRET };
  for (const NODE_ENV of ["development", "test"]) {
    assert.equal(readAdminConfig({ ...env, NODE_ENV }).websiteBaseUrl, "http://localhost:3000");
  }

  const prod = { ...env, NODE_ENV: "production" };
  for (const url of [
    undefined, " ", "http://website.example", "https:website.example",
    "https://website.example/path", "https://website.example/?query",
    "https://website.example/#fragment", "https://user:password@website.example",
  ]) {
    assert.throws(() => readAdminConfig({ ...prod, ADMIN_WEBSITE_BASE_URL: url }), /ADMIN_WEBSITE_BASE_URL/);
  }
  assert.equal(readAdminConfig({ ...prod, ADMIN_WEBSITE_BASE_URL: " https://website.example/ " }).websiteBaseUrl, "https://website.example");
});

async function setup(t, name) {
  const cleanup = [];
  const pg = await cluster({ after: (fn) => cleanup.push(fn) });
  const owner = await pg.database(name);
  const running = [];
  t.after(async () => {
    for (const server of running) await server.close();
    await owner.end();
    for (const fn of cleanup) await fn();
  });
  const start = async (overrides = {}) => {
    const admin = await createAdminApplication({
      NODE_ENV: "test",
      DATABASE_URL: pg.url("sahsah_app", name),
      ADMIN_SESSION_SECRET: SECRET,
      // AdminJS counts attempts per address across this whole test process.
      ADMIN_LOGIN_ATTEMPTS_PER_MINUTE: "1000",
      ADMIN_BOOTSTRAP_EMAIL: BOOTSTRAP.email,
      ADMIN_BOOTSTRAP_PASSWORD: BOOTSTRAP.password,
      ...overrides,
    });
    const server = admin.app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const handle = {
      admin,
      base: `http://127.0.0.1:${server.address().port}`,
      close: async () => {
        await new Promise((resolve) => server.close(resolve));
        await admin.close();
      },
    };
    running.push(handle);
    return handle;
  };
  return { owner, start };
}

async function login(base, email, password, headers) {
  const response = await fetch(`${base}/admin/login`, {
    method: "POST",
    headers,
    body: new URLSearchParams({ email, password }),
    redirect: "manual",
  });
  return { response, cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

const call = (base, cookie, page, { method = "GET", body, query = "" } = {}) =>
  fetch(`${base}/admin/api/pages/${page}${query}`, {
    method,
    headers: { Cookie: cookie, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify({ requestKey: randomUUID(), ...body }) : undefined,
    redirect: "manual",
  });

test("staff sign in against the database and anonymous visitors are turned away", { timeout: 120000 }, async (t) => {
  const { start } = await setup(t, "sahsah_admin_login");
  const { base } = await start();
  assert.deepEqual(await (await fetch(`${base}/health`)).json(), { status: "ok", service: "sahsah-admin" });
  const anonymous = await fetch(`${base}/admin`, { redirect: "manual" });
  assert.equal(anonymous.status, 302);
  assert.equal(anonymous.headers.get("location"), "/admin/login");
  const loginPage = await (await fetch(`${base}/admin/login`)).text();
  assert.match(loginPage, /Sahsah Admin/);
  assert.match(loginPage, /"welcomeHeader":"Sahsah staff dashboard"/);
  assert.match(loginPage, /"welcomeMessage":"Sign in with your staff account to manage Sahsah\."/);
  const stylesheet = loginPage.match(/href="(\/admin\/sahsah\.css)"/)?.[1];
  assert.ok(stylesheet, "the login template includes the branding stylesheet");
  const styles = await fetch(`${base}${stylesheet}`);
  assert.equal(styles.status, 200);
  assert.match(styles.headers.get("content-type"), /^text\/css/);
  const css = await styles.text();
  assert.match(css, /@media \(max-width: 1023px\)/, "screens under 1024 px wide get the notice");
  assert.match(css, /This screen size is not supported\./);
  assert.notEqual((await fetch(`${base}/admin/api/pages/audit-log`, { redirect: "manual" })).status, 200);

  const wrong = await login(base, BOOTSTRAP.email, "not-the-password");
  assert.notEqual(wrong.response.status, 302);
  assert.equal(wrong.cookie, undefined);
  const unknown = await login(base, "nobody@example.test", BOOTSTRAP.password);
  assert.equal(unknown.cookie, undefined);

  const ok = await login(base, ` ${BOOTSTRAP.email.toUpperCase()} `, BOOTSTRAP.password);
  assert.equal(ok.response.status, 302);
  const cookie = ok.response.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
  assert.match(cookie, /Path=\/admin/i);
  assert.equal((await fetch(`${base}/admin`, { headers: { Cookie: ok.cookie }, redirect: "manual" })).status, 200);
});

test("repeated wrong passwords lock the account out for a while", { timeout: 120000 }, async (t) => {
  const { start } = await setup(t, "sahsah_admin_lockout");
  const { base } = await start();
  for (let attempt = 0; attempt < 5; attempt++) await login(base, BOOTSTRAP.email, "wrong-password-123");
  const locked = await login(base, BOOTSTRAP.email, BOOTSTRAP.password);
  // The login page is rendered again (not a JSON error) and no session is issued.
  assert.equal(locked.cookie, undefined);
  assert.notEqual(locked.response.status, 302);
  assert.match(locked.response.headers.get("content-type") ?? "", /html/);
  assert.match(await locked.response.text(), /Sahsah Admin/);
});

test("the sign-in retry limit supplies a plain-language message", { timeout: 120000 }, async (t) => {
  const { start } = await setup(t, "sahsah_admin_retry");
  const { base } = await start({ ADMIN_LOGIN_ATTEMPTS_PER_MINUTE: "1", TRUSTED_PROXY_HOPS: "1" });
  const headers = { "X-Forwarded-For": "192.0.2.10" };
  const first = await login(base, BOOTSTRAP.email, "wrong-password-123", headers);
  assert.doesNotMatch(await first.response.text(), /"errorMessage":"tooManyRequests"/);
  const limited = await login(base, BOOTSTRAP.email, BOOTSTRAP.password, headers);
  assert.equal(limited.cookie, undefined);
  const page = await limited.response.text();
  assert.match(page, /"errorMessage":"tooManyRequests"/);
  assert.match(page, /"tooManyRequests":"Too many sign-in attempts\. Wait a minute before trying again\."/);
});

test("the first Super Admin is created from the environment on first boot only", { timeout: 120000 }, async (t) => {
  const { owner, start } = await setup(t, "sahsah_admin_bootstrap");
  // The content seed's inactive system Admin exists before the first boot and must not block it.
  await owner.query("INSERT INTO staff_accounts(id,role,normalized_email,password_hash,is_active) VALUES($1,'admin','content-import@sahsah.invalid','disabled',false)", [randomUUID()]);
  await assert.rejects(start({ ADMIN_BOOTSTRAP_EMAIL: "", ADMIN_BOOTSTRAP_PASSWORD: "" }), /ADMIN_BOOTSTRAP_EMAIL/);
  await assert.rejects(start({ ADMIN_BOOTSTRAP_EMAIL: `${"a".repeat(243)}@example.test` }), /ADMIN_BOOTSTRAP_EMAIL can be at most 254 characters/);
  const first = await start();
  await first.close();
  const before = await owner.query("SELECT role, normalized_email, password_hash FROM staff_accounts WHERE role='super_admin'");
  assert.equal(before.rows.length, 1);
  assert.equal(before.rows[0].role, "super_admin");
  assert.match(before.rows[0].password_hash, /^scrypt\$/);
  assert.ok(!before.rows[0].password_hash.includes(BOOTSTRAP.password));

  const second = await start({ ADMIN_BOOTSTRAP_EMAIL: "other@example.test", ADMIN_BOOTSTRAP_PASSWORD: "other-password-123" });
  assert.equal((await login(second.base, "other@example.test", "other-password-123")).cookie, undefined);
  assert.equal((await owner.query("SELECT 1 FROM staff_accounts WHERE role='super_admin'")).rowCount, 1);
  assert.equal((await owner.query("SELECT 1 FROM staff_audit_events WHERE action_code='staff.bootstrap'")).rowCount, 1);
});

test("a session survives a new app instance on the same database", { timeout: 120000 }, async (t) => {
  const { owner, start } = await setup(t, "sahsah_admin_sessions");
  const first = await start();
  const { cookie } = await login(first.base, BOOTSTRAP.email, BOOTSTRAP.password);
  const stored = await owner.query("SELECT session_hash FROM staff_sessions");
  assert.equal(stored.rowCount, 1);
  // Only a hash of the cookie's session id is stored.
  assert.ok(!cookie.includes(stored.rows[0].session_hash.toString("hex")));
  await first.close();
  const second = await start();
  assert.equal((await fetch(`${second.base}/admin`, { headers: { Cookie: cookie }, redirect: "manual" })).status, 200);
  assert.equal((await call(second.base, cookie, "audit-log")).status, 200);
  // Signing out removes the stored session.
  await fetch(`${second.base}/admin/logout`, { headers: { Cookie: cookie }, redirect: "manual" });
  assert.equal((await owner.query("SELECT 1 FROM staff_sessions")).rowCount, 0);
});

test("Super Admin manages staff with audit rows; Admin cannot reach staff management", { timeout: 120000 }, async (t) => {
  const { owner, start } = await setup(t, "sahsah_admin_staff");
  const { base } = await start();
  const root = (await login(base, BOOTSTRAP.email, BOOTSTRAP.password)).cookie;

  const staffPage = await (await call(base, root, "staff")).json();
  assert.equal(staffPage.maxEmailLength, 254);
  const tooLong = await call(base, root, "staff", { method: "POST", body: { op: "create", email: `${"a".repeat(243)}@example.test`, role: "admin" } });
  assert.equal(tooLong.status, 400);
  assert.deepEqual(await tooLong.json(), { error: "email_too_long" });

  const key = randomUUID();
  const created = await call(base, root, "staff", { method: "POST", body: { op: "create", email: "Helper@Example.test", role: "admin", requestKey: key } });
  assert.equal(created.status, 200);
  const account = await created.json();
  assert.equal(account.email, "helper@example.test");
  assert.ok(account.temporaryPassword.length >= 16);
  const audit = await owner.query("SELECT actor.normalized_email AS actor, e.details FROM staff_audit_events e JOIN staff_accounts actor ON actor.id=e.staff_account_id WHERE e.action_code='staff.create'");
  assert.equal(audit.rowCount, 1);
  assert.equal(audit.rows[0].actor, BOOTSTRAP.email);
  assert.ok(!JSON.stringify(audit.rows[0].details).includes(account.temporaryPassword));

  // The same intent sent again is applied once.
  const replay = await call(base, root, "staff", { method: "POST", body: { op: "create", email: "helper@example.test", role: "admin", requestKey: key } });
  assert.deepEqual(await replay.json(), { replayed: true });
  assert.equal((await owner.query("SELECT 1 FROM staff_accounts")).rowCount, 2);
  const duplicate = await call(base, root, "staff", { method: "POST", body: { op: "create", email: "helper@example.test", role: "admin" } });
  assert.equal(duplicate.status, 409);

  const helper = await login(base, "helper@example.test", account.temporaryPassword);
  assert.equal(helper.response.status, 302);
  assert.equal((await call(base, helper.cookie, "staff")).status, 403);
  assert.equal((await call(base, helper.cookie, "staff", { method: "POST", body: { op: "create", email: "x@example.test", role: "super_admin" } })).status, 403);
  assert.equal((await owner.query("SELECT 1 FROM staff_accounts")).rowCount, 2);
  // An Admin still reads the audit log.
  assert.equal((await call(base, helper.cookie, "audit-log")).status, 200);

  // Deactivation ends the open session at once and the account cannot sign in again.
  const rootId = (await owner.query("SELECT id FROM staff_accounts WHERE normalized_email=$1", [BOOTSTRAP.email])).rows[0].id;
  assert.equal((await call(base, root, "staff", { method: "POST", body: { op: "deactivate", id: account.id } })).status, 200);
  assert.notEqual((await call(base, helper.cookie, "audit-log")).status, 200);
  assert.equal((await fetch(`${base}/admin`, { headers: { Cookie: helper.cookie }, redirect: "manual" })).status, 302);
  assert.equal((await login(base, "helper@example.test", account.temporaryPassword)).cookie, undefined);
  assert.equal((await owner.query("SELECT 1 FROM staff_audit_events WHERE action_code='staff.deactivate' AND target_key=$1", [account.id])).rowCount, 1);

  // Rules that protect the last Super Admin and the acting user.
  assert.equal((await call(base, root, "staff", { method: "POST", body: { op: "deactivate", id: rootId } })).status, 409);
  assert.equal((await call(base, root, "staff", { method: "POST", body: { op: "role", id: rootId, role: "admin" } })).status, 409);
  assert.equal((await owner.query("SELECT is_active, role FROM staff_accounts WHERE id=$1", [rootId])).rows[0].role, "super_admin");

  // Reactivate, promote, and the new Super Admin cannot be left as the only remaining one to remove.
  assert.equal((await call(base, root, "staff", { method: "POST", body: { op: "reactivate", id: account.id } })).status, 200);
  assert.equal((await call(base, root, "staff", { method: "POST", body: { op: "role", id: account.id, role: "super_admin" } })).status, 200);
  assert.equal((await call(base, root, "staff", { method: "POST", body: { op: "role", id: account.id, role: "admin" } })).status, 200);

  const reset = await (await call(base, root, "staff", { method: "POST", body: { op: "reset-password", id: account.id } })).json();
  assert.notEqual(reset.temporaryPassword, account.temporaryPassword);
  assert.equal((await login(base, "helper@example.test", account.temporaryPassword)).cookie, undefined);
  assert.ok((await login(base, "helper@example.test", reset.temporaryPassword)).cookie);
  const actions = (await owner.query("SELECT DISTINCT action_code FROM staff_audit_events ORDER BY 1")).rows.map((row) => row.action_code);
  assert.deepEqual(actions, ["staff.bootstrap", "staff.change_role", "staff.create", "staff.deactivate", "staff.reactivate", "staff.reset_password"]);
});

test("Editors can publish content and answer messages through their restricted dashboard", { timeout: 120000 }, async (t) => {
  const { owner, start } = await setup(t, "sahsah_admin_editor");
  const deliveries = [];
  const mailer = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    deliveries.push(JSON.parse(Buffer.concat(chunks).toString()));
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ id: "test-reply" }));
  });
  await new Promise((resolve) => mailer.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => mailer.close(resolve)));
  const { base } = await start({
    RESEND_API_KEY: "re_test",
    RESEND_API_URL: `http://127.0.0.1:${mailer.address().port}`,
    SUPPORT_FROM_EMAIL: "support@example.test",
    CLOUDFLARE_ANALYTICS_URL: "https://analytics.example.test",
  });
  const root = (await login(base, BOOTSTRAP.email, BOOTSTRAP.password)).cookie;
  const post = (cookie, page, body) => call(base, cookie, page, { method: "POST", body });
  const get = (cookie, path) => fetch(`${base}${path}`, { headers: { Cookie: cookie }, redirect: "manual" });
  const ok = async (response) => {
    const result = await response;
    const data = await result.json();
    assert.equal(result.status, 200, JSON.stringify(data));
    return data;
  };
  const forbidden = async (response) => {
    const result = await response;
    assert.equal(result.status, 403, result.url);
    assert.deepEqual(await result.json(), { error: "forbidden" });
  };
  const account = await ok(post(root, "staff", { op: "create", email: "editor@example.test", role: "editor" }));
  assert.equal(account.role, "editor");
  const editor = await login(base, account.email, account.temporaryPassword);
  assert.equal(editor.response.status, 302);
  assert.ok(editor.cookie);
  const home = await get(editor.cookie, "/admin");
  assert.equal(home.status, 200);
  const state = JSON.parse((await home.text()).match(/window\.REDUX_STATE = (.+);/)?.[1] ?? "null");
  assert.equal(state?.session?.role, "editor");
  assert.equal(state?.session?.title, "Editor");
  for (const page of ["content", "messages", "public-site"]) {
    assert.equal((await get(editor.cookie, `/admin/pages/${page}`)).status, 200);
  }

  const write = (page, body) => ok(post(editor.cookie, page, body));
  const section = await write("content", { op: "section.create", nameAr: "قسم" });
  const category = await write("content", { op: "category.create", sectionId: section.id, nameAr: "فئة" });
  const pack = await write("content", { op: "pack.create", categoryId: category.id });
  const messageId = randomUUID();
  await owner.query(
    "INSERT INTO contact_submissions(id,request_key,request_digest,kind,support_reason,name,email,phone,message,created_at) VALUES($1,$2,$3,'support','technical','Player','player@example.test',$4,'Please help',now())",
    [messageId, randomUUID(), randomBytes(32), "+201012345678"],
  );

  // Warm the shared cache with a full response before reading Home as an Editor.
  const fullHome = await ok(get(root, "/admin/api/dashboard"));
  assert.equal(typeof fullHome.kpis.salesTodayEgp, "number");
  assert.equal(typeof fullHome.kpis.tokensInBanks, "number");
  const editorHome = await ok(get(editor.cookie, "/admin/api/dashboard"));
  assert.deepEqual(Object.keys(editorHome).sort(), ["ageSeconds", "cairoDate", "computedAt", "queues", "topCategories"]);
  assert.deepEqual(editorHome.queues, { drafts: 1, disliked: 0, messages: 1 });
  assert.ok(Array.isArray(editorHome.topCategories));
  for (let slot = 1; slot <= 6; slot++) {
    await write("content", { op: "question.save", packId: pack.id, slot, mode: "create", format: "STANDARD", promptAr: `سؤال ${slot}`, answerAr: `جواب ${slot}` });
  }
  await write("content", { op: "pack.publish", id: pack.id });
  assert.equal((await owner.query("SELECT publication_state FROM question_packs WHERE id=$1", [pack.id])).rows[0].publication_state, "published");

  const message = await ok(call(base, editor.cookie, "messages", { query: `?view=message&id=${messageId}` }));
  assert.equal(message.message.email, "player@example.test");
  assert.equal(message.message.phone, "+201012345678");
  assert.equal((await write("messages", { op: "reply", id: messageId, body: "We can help." })).status, "sent");
  assert.deepEqual(deliveries.map((delivery) => delivery.to), [["player@example.test"]]);
  assert.ok(!JSON.stringify(deliveries).includes(message.message.phone));
  await write("messages", { op: "close", id: messageId });
  await write("messages", { op: "reopen", id: messageId });
  await write("messages", { op: "reply.external", id: messageId, note: "Followed up by email." });

  for (const [slug, content] of Object.entries({
    about: { titleAr: "عن صحصح", bodyAr: "معلومات" },
    faq: { titleAr: "أسئلة", items: [{ questionAr: "سؤال", answerAr: "جواب" }] },
  })) {
    await write("public-site", { op: "page.save", slug, content });
    await write("public-site", { op: "page.publish", slug });
    await write("public-site", { op: "page.unpublish", slug });
  }
  const announcement = await write("public-site", { op: "announcement.create", titleAr: "خبر", bodyAr: "تحديث", startsAt: new Date(Date.now() + 86400000).toISOString() });
  await write("public-site", { op: "announcement.delete", id: announcement.id });

  await ok(post(root, "public-site", { op: "page.save", slug: "terms", content: { titleAr: "الشروط", bodyAr: "مسودة" } }));
  const publicPages = await ok(call(base, editor.cookie, "public-site", { query: "?view=pages" }));
  assert.deepEqual(publicPages.pages.map((page) => page.slug), ["about", "faq"]);
  assert.equal(publicPages.analyticsUrl, null);
  for (const page of ["shop", "players", "staff", "audit-log", "public-site?view=settings"]) {
    // A typed link lands on Home; the data behind the page stays refused.
    const html = await get(editor.cookie, `/admin/pages/${page}`);
    assert.equal(html.status, 302);
    assert.equal(html.headers.get("location"), "/admin");
    await forbidden(get(editor.cookie, `/admin/api/pages/${page}`));
  }
  await forbidden(get(editor.cookie, "/admin/resources/staff_accounts"));
  await forbidden(get(editor.cookie, "/admin/api/resources/staff_accounts/actions/list"));
  for (const [page, op] of [["shop", "product.create"], ["players", "credit"], ["staff", "create"]]) {
    await forbidden(post(editor.cookie, page, { op }));
  }
  for (const slug of ["terms", "privacy"]) {
    for (const op of ["page.save", "page.publish", "page.unpublish"]) {
      await forbidden(post(editor.cookie, "public-site", { op, slug, content: { titleAr: "عنوان", bodyAr: "نص" } }));
    }
  }
  for (const op of ["settings.save", "logo.upload", "logo.remove"]) await forbidden(post(editor.cookie, "public-site", { op }));
  const upload = new FormData();
  upload.set("op", "logo.upload");
  upload.set("file", new Blob(["test upload"]), "logo.png");
  await forbidden(fetch(`${base}/admin/api/pages/public-site`, { method: "POST", headers: { Cookie: editor.cookie }, body: upload }));

  const actions = (await owner.query("SELECT DISTINCT action_code FROM staff_audit_events WHERE staff_account_id=$1", [account.id])).rows.map((row) => row.action_code);
  for (const action of ["content.category.create", "content.pack.create", "content.pack.publish", "message.reply", "page.save", "announcement.create"]) {
    assert.ok(actions.includes(action), action);
  }

  await ok(post(root, "staff", { op: "role", id: account.id, role: "admin" }));
  assert.equal((await get(editor.cookie, "/admin")).status, 302, "the role change ends the old session");
  const promoted = await login(base, account.email, account.temporaryPassword);
  await ok(call(base, promoted.cookie, "audit-log"));
  await forbidden(call(base, promoted.cookie, "staff"));
  await forbidden(post(promoted.cookie, "staff", { op: "role", id: account.id, role: "super_admin" }));
  await ok(post(root, "staff", { op: "role", id: account.id, role: "super_admin" }));
  const superAdmin = await login(base, account.email, account.temporaryPassword);
  await ok(call(base, superAdmin.cookie, "staff"));
  const ownRole = await post(superAdmin.cookie, "staff", { op: "role", id: account.id, role: "editor" });
  assert.equal(ownRole.status, 409);
  assert.deepEqual(await ownRole.json(), { error: "cannot_change_own_role" });
  await ok(post(root, "staff", { op: "role", id: account.id, role: "editor" }));
  const demoted = await login(base, account.email, account.temporaryPassword);
  await forbidden(call(base, demoted.cookie, "audit-log"));
});

test("the audit log is keyset-paginated and filters by staff and action", { timeout: 120000 }, async (t) => {
  const { owner, start } = await setup(t, "sahsah_admin_audit");
  const { base } = await start();
  const root = (await login(base, BOOTSTRAP.email, BOOTSTRAP.password)).cookie;
  const rootId = (await owner.query("SELECT id FROM staff_accounts")).rows[0].id;
  const other = randomUUID();
  await owner.query("INSERT INTO staff_accounts(id,role,normalized_email,password_hash) VALUES($1,'admin','second@example.test','fixture')", [other]);
  // Thirty events share one timestamp, so the id tiebreak of the cursor is exercised.
  for (let index = 0; index < 30; index++) {
    await owner.query(
      "INSERT INTO staff_audit_events(id,staff_account_id,action_code,target_kind,target_key,request_key,created_at) VALUES($1,$2,$3,'thing',$4,$5,'2030-01-01T00:00:00Z')",
      [randomUUID(), index % 3 === 0 ? other : rootId, index % 2 === 0 ? "test.even" : "test.odd", String(index), randomUUID()],
    );
  }
  const seen = new Set();
  let cursor = "", pages = 0;
  do {
    const page = await (await call(base, root, "audit-log", { query: cursor ? `?cursor=${encodeURIComponent(cursor)}` : "" })).json();
    for (const row of page.rows) {
      assert.ok(!seen.has(row.id), "no row repeats across pages");
      seen.add(row.id);
    }
    pages++;
    cursor = page.nextCursor ?? "";
  } while (cursor);
  assert.equal(seen.size, 31);
  assert.equal(pages, 2);

  const byStaff = await (await call(base, root, "audit-log", { query: `?staff=${other}` })).json();
  assert.equal(byStaff.rows.length, 10);
  assert.ok(byStaff.rows.every((row) => row.staffEmail === "second@example.test"));
  const byAction = await (await call(base, root, "audit-log", { query: "?action=test.odd" })).json();
  assert.equal(byAction.rows.length, 15);
  assert.equal((await call(base, root, "audit-log", { query: "?cursor=garbage" })).status, 400);
});

test("deleting an unused draft removes its catalog rows once and preserves assets and exposure history", { timeout: 120000 }, async (t) => {
  const { owner, start } = await setup(t, "sahsah_admin_pack_delete");
  const { base } = await start();
  const { cookie } = await login(base, BOOTSTRAP.email, BOOTSTRAP.password);
  const post = (body) => call(base, cookie, "content", { method: "POST", body });
  const categoryId = randomUUID(), packId = randomUUID(), otherPackId = randomUUID();
  const questionId = randomUUID(), retiredId = randomUUID(), assetId = randomUUID();
  await owner.query("INSERT INTO categories(id,name_ar,display_order) VALUES($1,'Category',1)", [categoryId]);
  await owner.query("INSERT INTO question_packs(id,category_id,pack_number) VALUES($1,$3,1),($2,$3,2)", [packId, otherPackId, categoryId]);
  await owner.query(
    "INSERT INTO questions(id,pack_id,slot_number,format,prompt_ar,answer_ar,retired_at) VALUES($1,$3,1,'STANDARD','Prompt','Answer',NULL),($2,$3,1,'STANDARD','Old prompt','Old answer',now())",
    [questionId, retiredId, packId],
  );
  await owner.query(
    "INSERT INTO media_assets(id,media_kind,storage_provider,storage_namespace,storage_key,uploaded_by_staff_id) SELECT $1,'image','r2','test','image.png',id FROM staff_accounts WHERE normalized_email=$2",
    [assetId, BOOTSTRAP.email],
  );
  await owner.query("INSERT INTO question_media(question_id,media_role,media_asset_id) VALUES($1,'prompt_image',$2)", [retiredId, assetId]);

  const pack = () => call(base, cookie, "content", { query: `?view=pack&id=${packId}` });
  assert.equal((await (await pack()).json()).deletable, true);
  const body = { op: "pack.delete", id: packId, requestKey: randomUUID() };
  const responses = await Promise.all([post(body), post(body)]);
  assert.deepEqual(responses.map((response) => response.status), [200, 200]);
  const outcomes = await Promise.all(responses.map((response) => response.json()));
  assert.deepEqual(outcomes.find((result) => result.id), { id: packId });
  assert.deepEqual(outcomes.find((result) => result.replayed), { replayed: true });
  assert.equal((await pack()).status, 404);
  assert.equal((await owner.query("SELECT 1 FROM questions WHERE pack_id=$1", [packId])).rowCount, 0);
  assert.equal((await owner.query("SELECT 1 FROM question_media WHERE question_id=$1", [retiredId])).rowCount, 0);
  assert.equal((await owner.query("SELECT 1 FROM media_assets WHERE id=$1", [assetId])).rowCount, 1);
  const category = await (await call(base, cookie, "content", { query: `?view=category&id=${categoryId}` })).json();
  assert.deepEqual(category.packs.map(({ id, packNumber }) => ({ id, packNumber })), [{ id: otherPackId, packNumber: 2 }]);
  assert.deepEqual((await owner.query("SELECT action_code, details FROM staff_audit_events WHERE target_kind='pack' AND target_key=$1", [packId])).rows, [
    { action_code: "content.pack.delete", details: { categoryId, packNumber: 1 } },
  ]);

  const exposedQuestion = randomUUID(), accountId = randomUUID();
  await owner.query("INSERT INTO accounts(id,display_name,phone_e164,phone_verified_at) VALUES($1,'Player','+201230000001',now())", [accountId]);
  await owner.query("INSERT INTO questions(id,pack_id,slot_number,format,prompt_ar,answer_ar,retired_at) VALUES($1,$2,1,'STANDARD','Prompt','Answer',now())", [exposedQuestion, otherPackId]);
  await owner.query("INSERT INTO account_question_exposures(account_id,question_id) VALUES($1,$2)", [accountId, exposedQuestion]);
  const used = await (await call(base, cookie, "content", { query: `?view=pack&id=${otherPackId}` })).json();
  assert.equal(used.deletable, false);
  const refusal = await post({ op: "pack.delete", id: otherPackId });
  assert.equal(refusal.status, 409);
  assert.deepEqual(await refusal.json(), { error: "pack_in_use" });
  assert.equal((await owner.query("SELECT 1 FROM account_question_exposures WHERE account_id=$1 AND question_id=$2", [accountId, exposedQuestion])).rowCount, 1);
  assert.equal((await owner.query("SELECT 1 FROM staff_audit_events WHERE target_kind='pack' AND target_key=$1", [otherPackId])).rowCount, 0);
});

test("unpublishing hides a pack from new games and room or game usage prevents deletion", { timeout: 120000 }, async (t) => {
  const f = await gameplayFixture(t, { hosts: 1 });
  const admin = await createAdminApplication({
    NODE_ENV: "test",
    DATABASE_URL: f.pg.url("sahsah_app", "sahsah_gameplay_races"),
    ADMIN_SESSION_SECRET: SECRET,
    ADMIN_LOGIN_ATTEMPTS_PER_MINUTE: "1000",
    ADMIN_BOOTSTRAP_EMAIL: BOOTSTRAP.email,
    ADMIN_BOOTSTRAP_PASSWORD: BOOTSTRAP.password,
  });
  const server = admin.app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await admin.close();
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const { response, cookie } = await login(base, BOOTSTRAP.email, BOOTSTRAP.password);
  assert.equal(response.status, 302);
  assert.ok(cookie);
  const { packId, categoryId } = f.selections[0];
  const post = (op, requestKey) => call(base, cookie, "content", { method: "POST", body: { op, id: packId, ...(requestKey ? { requestKey } : {}) } });
  const pack = async () => (await (await call(base, cookie, "content", { query: `?view=pack&id=${packId}` })).json());
  const catalogCount = async () => (await f.call("GET", "/categories?limit=50")).body.items.find((item) => item.id === categoryId).publishedPackCount;
  const catalogPacks = async () => (await f.call("GET", `/categories/${categoryId}/packs`)).body.items.map(({ id }) => id);
  const refuseDelete = async () => {
    const before = await pack();
    assert.equal(before.deletable, false);
    const refusal = await post("pack.delete");
    assert.equal(refusal.status, 409);
    assert.deepEqual(await refusal.json(), { error: "pack_in_use" });
    assert.deepEqual(await pack(), before);
  };

  const room = await f.create();
  await refuseDelete();
  assert.equal((await f.owner.query("SELECT 1 FROM room_pack_selections WHERE pack_id=$1", [packId])).rowCount, 1);
  const started = await f.call("POST", `/rooms/${room.roomId}/games`, {
    expectedRoomVersion: room.roomVersion, expectedReadyGeneration: room.readyGeneration,
  }, { control: room.control });
  assert.equal(started.status, 201, JSON.stringify(started.body));
  // Remove the lobby selection so this refusal relies on the game.
  await f.owner.query("DELETE FROM room_pack_selections WHERE pack_id=$1", [packId]);
  await refuseDelete();
  assert.equal((await f.owner.query("SELECT 1 FROM game_packs WHERE pack_id=$1", [packId])).rowCount, 1);

  const snapshots = async () => (await f.owner.query(
    "SELECT source_question_id, content_snapshot FROM game_questions WHERE game_id=$1 AND board_position=1 ORDER BY question_position", [started.body.gameId],
  )).rows;
  const before = await snapshots();
  const packRow = async () => (await f.owner.query("SELECT content_revision, updated_at, archived_at FROM question_packs WHERE id=$1", [packId])).rows[0];
  const previous = await packRow();
  assert.equal(await catalogCount(), 1);
  assert.deepEqual(await catalogPacks(), [packId]);
  const key = randomUUID();
  assert.equal((await post("pack.unpublish", key)).status, 200);
  assert.equal((await pack()).pack.publicationState, "draft");
  const current = await packRow();
  assert.equal(BigInt(current.content_revision), BigInt(previous.content_revision) + 1n);
  assert.ok(current.updated_at > previous.updated_at);
  assert.equal(current.archived_at, null);
  assert.equal(await catalogCount(), 0);
  assert.deepEqual(await catalogPacks(), []);
  assert.deepEqual(await snapshots(), before);

  const replay = await post("pack.unpublish", key);
  assert.equal(replay.status, 200);
  assert.deepEqual(await replay.json(), { replayed: true });
  const unchanged = await post("pack.unpublish");
  assert.equal(unchanged.status, 409);
  assert.deepEqual(await unchanged.json(), { error: "no_change" });
  assert.deepEqual(await packRow(), current);
  assert.deepEqual((await f.owner.query("SELECT action_code FROM staff_audit_events WHERE target_kind='pack' AND target_key=$1", [packId])).rows, [
    { action_code: "content.pack.unpublish" },
  ]);

  assert.equal((await post("pack.publish")).status, 200);
  assert.equal((await post("pack.archive")).status, 200);
  const archivedAt = (await packRow()).archived_at;
  assert.ok(archivedAt);
  assert.equal((await post("pack.unpublish")).status, 200);
  assert.equal((await pack()).pack.publicationState, "draft");
  assert.deepEqual((await packRow()).archived_at, archivedAt);
});
