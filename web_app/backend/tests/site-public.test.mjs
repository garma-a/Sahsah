import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { digest } from "../dist/gameplay/platform/proof.js";
import { gameplayFixture } from "./gameplay/fixture.mjs";

const MINUTE = 60000;
const plain = (base) => async (method, path, body, headers = {}) => {
  const response = await fetch(base + path, { method, headers: { "Content-Type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, headers: response.headers, body: await response.json() };
};
const staffId = async (o) => (await o.query("SELECT id FROM staff_accounts LIMIT 1")).rows[0].id;

test("public site: live announcements, published pages, site settings", { timeout: 240000 }, async (t) => {
  const f = await gameplayFixture(t, { hosts: 1, tokens: 1 });
  const o = f.owner, call = plain(f.base), staff = await staffId(o);
  const announce = (over, startMinutes, endMinutes = null) =>
    o.query(
      "INSERT INTO announcements(id,title_ar,title_franco,body_ar,body_franco,link_label,link_url,starts_at,ends_at,is_active,created_by_staff_id,updated_by_staff_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)",
      [randomUUID(), over.title, over.franco ?? null, "body", over.bodyFranco ?? null, over.link ? "Open" : null, over.link ?? null, new Date(Date.now() + startMinutes * MINUTE), endMinutes === null ? null : new Date(Date.now() + endMinutes * MINUTE), over.active ?? true, staff],
    );
  await announce({ title: "live older" }, -120);
  await announce({ title: "live newest", franco: "Live franco", link: "/faq" }, -10, 60);
  await announce({ title: "scheduled" }, 30);
  await announce({ title: "ended" }, -120, -60);
  await announce({ title: "inactive", active: false }, -30);
  // The database refuses addresses that are neither https nor a same-site path.
  for (const bad of ["http://example.test", "//example.test", "javascript:alert(1)", "/\\example.test", "https://a b"])
    await assert.rejects(announce({ title: "bad", link: bad }, -1), /announcements_link_shape/, bad);

  const list = await call("GET", "/announcements");
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.items.map((i) => i.title), ["live newest", "live older"], "only live, newest start first");
  assert.equal(list.body.items[0].linkUrl, "/faq");
  assert.equal(list.body.items[0].linkLabel, "Open");
  assert.equal(list.body.items[1].linkUrl, undefined);
  assert.match(list.headers.get("cache-control"), /public, max-age=30/);
  assert.equal((await call("GET", "/announcements?language=franco")).body.items[0].title, "Live franco");
  assert.equal((await call("GET", "/announcements?language=de")).body.code, "INVALID_LANGUAGE");
  // Kept briefly in process: a change shows up after the cache lifetime, not on the very next read.
  await announce({ title: "brand new" }, -1);
  assert.equal((await call("GET", "/announcements")).body.items.length, 2);

  // pages: nothing exists until staff publish it
  assert.equal((await call("GET", "/pages/about")).status, 404);
  const page = (slug, content, published) => o.query("INSERT INTO public_pages(id,slug,content,is_published,updated_by_staff_id,updated_at) VALUES($1,$2,$3,$4,$5,now())", [randomUUID(), slug, content, published, staff]);
  await page("about", { titleAr: "عن صحصح", titleFranco: "An Sahsah", bodyAr: "فقرة", bodyFranco: "Fakra" }, false);
  const hidden = await call("GET", "/pages/about");
  assert.equal(hidden.status, 404);
  assert.equal(hidden.body.code, "NOT_FOUND");
  await o.query("UPDATE public_pages SET is_published=true WHERE slug='about'");
  const about = await call("GET", "/pages/about");
  assert.equal(about.status, 200);
  assert.deepEqual([about.body.slug, about.body.title, about.body.body], ["about", "عن صحصح", "فقرة"]);
  assert.equal((await call("GET", "/pages/about?language=franco")).body.body, "Fakra");
  await page("faq", { titleAr: "أسئلة", items: [{ questionAr: "س؟", answerAr: "ج", answerFranco: "G" }, { questionAr: "", answerAr: "dropped" }] }, true);
  const faq = await call("GET", "/pages/faq?language=franco");
  assert.deepEqual(faq.body.items, [{ question: "س؟", answer: "G" }], "Arabic fallback, malformed items dropped");
  assert.equal(faq.body.body, undefined);
  await page("terms", { titleAr: "شروط" }, true);
  assert.equal((await call("GET", "/pages/terms")).status, 404, "a published page without text does not render");
  assert.equal((await call("GET", "/pages/unknown")).status, 404);
  assert.equal((await call("GET", "/pages/about?x=1&language=zz")).status, 400);

  // settings
  await o.query("INSERT INTO site_settings(id,branding,updated_by_staff_id,updated_at) VALUES(1,$1,$2,now())", [{ supportPhone: "+20 100 000 0000", supportEmail: "help@example.test", facebookUrl: "https://facebook.com/sahsah", whatsapp: " ", ticker: [{ text: "خصم", link: "/tokens" }, { text: "بره", link: "javascript:alert(1)" }, { text: " " }, { link: "/x" }, "junk"] }, staff]);
  const settings = await call("GET", "/site");
  assert.match(settings.headers.get("cache-control"), /max-age=30/);
  assert.equal(settings.status, 200);
  assert.equal(settings.body.repeatConsent, true);
  assert.deepEqual(Object.keys(settings.body).sort(), ["facebookUrl", "identityMode", "repeatConsent", "supportEmail", "supportPhone", "ticker"]);
  assert.deepEqual(settings.body.ticker, [{ text: "خصم", link: "/tokens" }, { text: "بره" }], "malformed banner lines and unsafe links are dropped");
});

const PHONE = "+201012345678";
const SUPPORT = { kind: "support", reason: "technical", phone: PHONE, email: "player@example.test", message: "The game froze on question two." };

test("contact form: three shapes, linked account, idempotent, honeypot, unknown fields refused", { timeout: 240000 }, async (t) => {
  process.env.GAMEPLAY_CONTACT_PER_HOUR = "100";
  t.after(() => delete process.env.GAMEPLAY_CONTACT_PER_HOUR);
  const f = await gameplayFixture(t, { hosts: 1, tokens: 1 });
  const o = f.owner, call = plain(f.base);
  const send = (body, key = randomUUID(), headers = {}) => call("POST", "/contact", body, { "Idempotency-Key": key, ...headers });
  const rows = async () => (await o.query("SELECT * FROM contact_submissions ORDER BY created_at")).rows;

  const first = await send({ ...SUPPORT, name: "  Sara  ", phone: "010 1234 5678" });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.deepEqual(Object.keys(first.body).sort(), ["id", "receivedAt"]);
  assert.match(first.body.receivedAt, /^\d{4}-\d\d-\d\dT/);
  let [row] = await rows();
  assert.deepEqual([row.id, row.kind, row.support_reason, row.business_kind, row.email, row.name, row.rating, row.account_id, row.state], [first.body.id, "support", "technical", null, "player@example.test", "Sara", null, null, "open"]);

  const business = await send({ kind: "business", businessKind: "influencer", phone: "+20 10 1234 5678", email: "b@example.test", handle: "@creator", message: "Let us work together." });
  assert.equal(business.status, 201);
  const rated = await send({ kind: "experience", phone: "٠١٠ ١٢٣٤ ٥٦٧٨", rating: 5 });
  assert.equal(rated.status, 201);
  const wrote = await send({ kind: "experience", phone: "+20 010 1234 5678", message: "Loved it" });
  assert.equal(wrote.status, 201);
  const all = await rows();
  assert.deepEqual(all.map((r) => r.phone), [PHONE, PHONE, PHONE, PHONE]);
  assert.deepEqual(all.slice(1).map((r) => [r.kind, r.business_kind, r.support_reason, r.handle, r.rating, r.message]), [
    ["business", "influencer", null, "@creator", null, "Let us work together."],
    ["experience", null, null, null, 5, null],
    ["experience", null, null, null, null, "Loved it"],
  ]);

  for (const [request, reason, businessKind] of [
    [{ ...SUPPORT, reason: "refund", message: "Please refund my purchase." }, "refund", null],
    [{ kind: "business", businessKind: "question_removal", email: "b@example.test", message: "Please remove the question that names me." }, null, "question_removal"],
  ]) {
    const key = randomUUID();
    const submitted = await send(request, key);
    assert.equal(submitted.status, 201, JSON.stringify(submitted.body));
    const replayed = await send(request, key);
    assert.equal(replayed.status, 201);
    assert.equal(replayed.headers.get("idempotency-replayed"), "true");
    assert.deepEqual(replayed.body, submitted.body);
    const { rows: stored } = await o.query(
      "SELECT id, kind, support_reason, business_kind FROM contact_submissions WHERE request_key=$1",
      [key],
    );
    assert.deepEqual(stored, [{ id: submitted.body.id, kind: request.kind, support_reason: reason, business_kind: businessKind }]);
  }

  // Older clients can still submit any form without a phone.
  const { phone: _phone, ...legacySupport } = SUPPORT;
  for (const request of [
    legacySupport,
    { kind: "business", businessKind: "business", email: "b@example.test", message: "Long enough" },
    { kind: "experience", rating: 5 },
  ]) {
    const legacy = await send(request);
    assert.equal(legacy.status, 201, JSON.stringify(legacy.body));
    const { rows: [stored] } = await o.query("SELECT phone FROM contact_submissions WHERE id=$1", [legacy.body.id]);
    assert.equal(stored.phone, null);
  }

  // Seed a receipt with the digest used before the phone field existed.
  const legacyKey = randomUUID(), legacyId = randomUUID(), receivedAt = new Date().toISOString();
  await o.query(
    "INSERT INTO contact_submissions(id,request_key,request_digest,kind,support_reason,email,message,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
    [legacyId, legacyKey, digest("contact", "contact", { ...legacySupport, accountId: null }), legacySupport.kind, legacySupport.reason, legacySupport.email, legacySupport.message, receivedAt],
  );
  const before = (await rows()).length;
  const legacyReplay = await send(legacySupport, legacyKey);
  assert.equal(legacyReplay.status, 201);
  assert.deepEqual(legacyReplay.body, { id: legacyId, receivedAt });
  assert.equal(legacyReplay.headers.get("idempotency-replayed"), "true");
  assert.equal((await send({ ...legacySupport, phone: PHONE }, legacyKey)).body.code, "OPERATION_CONFLICT");

  // Refused shapes: nothing is stored.
  for (const phone of ["+20111234", "+966501234567", "02 2345 6789", "01012345678 ext 2", ""]) {
    const invalidPhone = await send({ ...SUPPORT, phone });
    assert.equal(invalidPhone.status, 400);
    assert.equal(invalidPhone.body.code, "INVALID_PHONE");
  }
  for (const [name, body] of Object.entries({
    "support without reason": { ...SUPPORT, reason: undefined },
    "support bad reason": { ...SUPPORT, reason: "other" },
    "support bad email": { ...SUPPORT, email: "not-an-email" },
    "support short message": { ...SUPPORT, message: "hey" },
    "support blank message": { ...SUPPORT, message: "        " },
    "business without kind": { kind: "business", phone: PHONE, email: "a@example.test", message: "long enough" },
    "business bad kind": { kind: "business", businessKind: "other", phone: PHONE, email: "a@example.test", message: "long enough" },
    "experience empty": { kind: "experience", phone: PHONE },
    "experience blank": { kind: "experience", phone: PHONE, message: "   " },
    "rating out of range": { kind: "experience", phone: PHONE, rating: 6 },
    "unknown field": { ...SUPPORT, accountId: randomUUID() },
    "unknown kind": { kind: "other", message: "long enough" },
    "mixed shape": { ...SUPPORT, rating: 3 },
    "message too long": { ...SUPPORT, message: "x".repeat(1001) },
    "null phone": { ...SUPPORT, phone: null },
  })) {
    const r = await send(body);
    assert.equal(r.status, 400, name);
    assert.equal(r.body.code, "INVALID_INPUT", name);
  }
  assert.equal((await call("POST", "/contact", SUPPORT)).status, 400, "an Idempotency-Key is required");
  assert.equal((await rows()).length, before);

  // Idempotent: the same key and body replays the stored receipt; a different body conflicts.
  const key = randomUUID();
  const one = await send(SUPPORT, key), two = await send(SUPPORT, key);
  assert.equal(one.status, 201);
  assert.equal(two.status, 201);
  assert.equal(two.body.id, one.body.id);
  assert.equal(two.body.receivedAt, one.body.receivedAt);
  assert.equal(two.headers.get("idempotency-replayed"), "true");
  assert.equal((await rows()).length, before + 1);
  const conflict = await send({ ...SUPPORT, message: "A different message entirely." }, key);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.code, "OPERATION_CONFLICT");
  assert.equal((await send({ ...SUPPORT, phone: "+201112345678" }, key)).body.code, "OPERATION_CONFLICT");

  // The honeypot looks like success and stores nothing.
  const bot = await send({ ...SUPPORT, website: "http://spam.example" });
  assert.equal(bot.status, 201);
  assert.equal((await rows()).length, before + 1);

  // A signed-in sender is linked to the account; a rejected credential still lets the message through, unlinked.
  const signed = await send(SUPPORT, randomUUID(), { Authorization: "Bearer a0" });
  assert.equal(signed.status, 201);
  assert.equal((await o.query("SELECT account_id FROM contact_submissions WHERE id=$1", [signed.body.id])).rows[0].account_id, f.accounts[0]);
  const stale = await send(SUPPORT, randomUUID(), { Authorization: "Bearer unknown-credential" });
  assert.equal(stale.status, 201);
  assert.equal((await o.query("SELECT account_id FROM contact_submissions WHERE id=$1", [stale.body.id])).rows[0].account_id, null);
  // Another account cannot take over the same key.
  assert.equal((await send(SUPPORT, signed.body.id === key ? randomUUID() : key, { Authorization: "Bearer a0" })).status, 409);
});

test("contact form: each client has a tight budget", { timeout: 240000 }, async (t) => {
  process.env.GAMEPLAY_CONTACT_PER_HOUR = "3";
  t.after(() => delete process.env.GAMEPLAY_CONTACT_PER_HOUR);
  const f = await gameplayFixture(t, { hosts: 1, tokens: 1 });
  const call = plain(f.base);
  const send = () => call("POST", "/contact", SUPPORT, { "Idempotency-Key": randomUUID() });
  for (let i = 0; i < 3; i++) assert.equal((await send()).status, 201);
  const refused = await send();
  assert.equal(refused.status, 429);
  assert.equal(refused.body.code, "RATE_LIMITED");
  assert.ok(Number(refused.headers.get("retry-after")) > 0);
  assert.equal((await f.owner.query("SELECT count(*)::int AS n FROM contact_submissions")).rows[0].n, 3);
});

test("an invalid contact rate setting fails startup", async () => {
  const { httpRatePolicy } = await import("../dist/gameplay/platform/http.js");
  assert.equal(httpRatePolicy({}).contactPerHour, 5);
  assert.throws(() => httpRatePolicy({ GAMEPLAY_CONTACT_PER_HOUR: "0" }), /INVALID_HTTP_RATE_CONFIGURATION|invalid/i);
});

test("promo posters are public, ordered and cached only until the next window boundary", { timeout: 240000 }, async (t) => {
  process.env.GAMEPLAY_PUBLIC_MEDIA_BASE_URL = "https://media.example.test";
  t.after(() => { delete process.env.GAMEPLAY_PUBLIC_MEDIA_BASE_URL; });
  const fixture = await gameplayFixture(t, { hosts: 0 });
  const { owner } = fixture, call = plain(fixture.base);
  const staff = await staffId(owner);
  const asset = async (scope) => {
    const id = randomUUID();
    await owner.query(`INSERT INTO media_assets
      (id, media_kind, state, ready_at, access_scope, storage_provider, storage_namespace, storage_key, content_type, byte_size, width_px, height_px, sha256, uploaded_by_staff_id)
      VALUES ($1, 'image', 'ready', now(), $2, 'local', 'test', $3, 'image/png', 50, 1080, 1350, $4, $5)`,
    [id, scope, `promo-posters/${id}.png`, Buffer.alloc(32), staff]);
    return id;
  };
  const image = await asset("public"), privateImage = await asset("private");
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const starts = now + 10_000, ends = now + 20_000;
  const poster = async ({ title, position, isActive = true, start = null, end = null, imageId = image, link = null,
    titleFranco = null, bodyFranco = null, tagFranco = null, linkLabelFranco = null }) => {
    const id = randomUUID();
    await owner.query(`INSERT INTO promo_posters (id, image_asset_id, title, body, tag, position, is_active, starts_at, ends_at, link_label, link_url,
      title_franco, body_franco, tag_franco, link_label_franco)
      VALUES ($1,$2,$3,'تفاصيل العرض','جديد',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [id, imageId, title, position, isActive, start && new Date(start), end && new Date(end), link && "العب", link,
      titleFranco, bodyFranco, tagFranco, linkLabelFranco]);
    return id;
  };
  await poster({ title: "inactive", position: 0, isActive: false });
  assert.deepEqual((await call("GET", "/promo-posters")).body, { items: [] });
  now += 31_000;
  const nextStart = starts + 31_000, nextEnd = ends + 31_000;
  const first = await poster({
    title: "العرض الأول", position: 2, end: nextEnd, link: "/#shelves",
    titleFranco: "El 3ard el awal", bodyFranco: "Tafasil el 3ard", tagFranco: "Gedid", linkLabelFranco: "El3ab",
  });
  const later = await poster({ title: "عرض تاني", position: 9, link: "/faq" });
  const tie = await poster({ title: "عرض جديد", titleFranco: "3ard gedid", position: 9 });
  const scheduled = await poster({ title: "scheduled", position: 1, start: nextStart });
  await poster({ title: "ended", position: 0, end: now - 1000 });
  await poster({ title: "private image", position: 0, imageId: privateImage });

  const ids = [later, tie].sort();
  const list = await call("GET", "/promo-posters");
  assert.equal(list.status, 200, JSON.stringify(list.body));
  assert.deepEqual(list.body.items.map((item) => item.id), [first, ...ids]);
  assert.deepEqual(list.body.items[0], {
    id: first, imageUrl: `https://media.example.test/promo-posters/${image}.png`,
    title: "العرض الأول", body: "تفاصيل العرض", tag: "جديد", linkLabel: "العب", linkUrl: "/#shelves",
    endsAt: new Date(nextEnd).toISOString(),
  });
  assert.match(list.headers.get("cache-control"), /public, max-age=10, must-revalidate/);
  const francoPath = "/promo-posters?language=franco";
  const arPath = "/promo-posters?language=ar";
  const franco = await call("GET", francoPath);
  assert.equal(franco.status, 200, JSON.stringify(franco.body));
  assert.deepEqual(franco.body.items.map(({ id }) => id), [first, ...ids]);
  assert.deepEqual(franco.body.items[0], {
    ...list.body.items[0], title: "El 3ard el awal", body: "Tafasil el 3ard", tag: "Gedid", linkLabel: "El3ab",
  });
  assert.deepEqual(franco.body.items.find(({ id }) => id === later), list.body.items.find(({ id }) => id === later));
  assert.deepEqual(franco.body.items.find(({ id }) => id === tie), {
    ...list.body.items.find(({ id }) => id === tie), title: "3ard gedid",
  });
  assert.equal(franco.body.items.find(({ id }) => id === tie).linkLabel, undefined);
  assert.equal(franco.headers.get("cache-control"), list.headers.get("cache-control"));

  // Both languages reuse their own cached values after a write, until the next window boundary.
  await owner.query("UPDATE promo_posters SET title=$1, title_franco=$2 WHERE id=$3", ["عرض محدّث", "3ard mota7adas", first]);
  assert.deepEqual((await call("GET", arPath)).body, list.body);
  assert.deepEqual((await call("GET", francoPath)).body, franco.body);
  for (const [query, code] of [
    ["language=franco&extra=1", "INVALID_INPUT"],
    ["language=de", "INVALID_LANGUAGE"],
    ["language=ar&language=franco", "INVALID_LANGUAGE"],
  ]) {
    const refused = await call("GET", `/promo-posters?${query}`);
    assert.deepEqual([refused.status, refused.body.code], [400, code]);
  }
  now = nextStart;
  for (const [path, title] of [[arPath, "عرض محدّث"], [francoPath, "3ard mota7adas"]]) {
    const result = (await call("GET", path)).body.items;
    assert.deepEqual(result.map(({ id }) => id), [scheduled, first, ...ids]);
    assert.equal(result[1].title, title);
  }
  now = nextEnd;
  for (const path of [arPath, francoPath]) {
    assert.deepEqual((await call("GET", path)).body.items.map(({ id }) => id), [scheduled, ...ids]);
  }

  // The public list is bounded: the first ten by position, then id.
  now += 31_000;
  const extra = [];
  for (let position = 20; position < 29; position++) extra.push(await poster({ title: `extra ${position}`, position }));
  const bounded = (await call("GET", "/promo-posters")).body.items.map((item) => item.id);
  assert.deepEqual(bounded, [scheduled, ...ids, ...extra].slice(0, 10));
  assert.equal(bounded.length, 10);
});
