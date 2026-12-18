import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SqliteTestDatabase } from './sqlite-test-db';
import { productionApi } from '../../production/app';
import { handleApi, type Env } from '../../worker/api';

let db: SqliteTestDatabase, env: Env;
const origin = 'https://homecheck.test';
const values = (over = {}) => ({ idempotencyKey: crypto.randomUUID(), name: 'Test Person', email: 'Test@Example.test', contactConsent: false, website: '', ...over });
const identity = vi.fn(async () => null);
const call = (body: unknown, from = origin, method = 'POST') => productionApi(env, { identity, route: async () => new Response() })(new Request(origin + '/api/check-contact', { method, headers: { origin: from, 'content-type': 'application/json', 'x-forwarded-for': '192.0.2.9' }, body: method === 'POST' ? JSON.stringify(body) : undefined }));
const admin = (path: string, method = 'GET', data?: unknown) => handleApi(new Request(origin + path, { method, headers: { origin, 'content-type': 'application/json' }, body: data ? JSON.stringify(data) : undefined }), env, async () => ({ id: 'staff', email: 'staff@example.test', emailVerified: true, name: 'staff' }));
const count = async (table: string) => (await db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>())?.n;
beforeEach(() => {
  db = new SqliteTestDatabase();
  env = { DB: db, APP_ORIGIN: origin, ASSETS: { fetch: async () => new Response() }, MYINTEL_ADMIN_EMAIL: 'staff@example.test', LEADS: { enabled: true, deliveryEnabled: true, origin, rateLimitSalt: 'test-only-salt', staffEmail: 'austin@myintelhome.com', allowedEmails: ['austin@myintelhome.com'], sender: 'plans@example.test', apiKey: 'not-a-real-key' } };
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ id: 'test-provider-message' })));
});
afterEach(() => { db.close(); vi.unstubAllGlobals(); vi.restoreAllMocks(); identity.mockClear(); });

it('stores a guest name and email once, without sending staff mail when permission is not given', async () => {
  const v = values();
  for (let i = 0; i < 2; i++) { const r = await call(v); expect(r.status).toBe(200); expect(await r.json()).toEqual({ ok: true }); }
  const row = await db.prepare('SELECT * FROM website_inquiries').first();
  expect(row).toMatchObject({ type: 'home_check', name: 'Test Person', email: 'test@example.test', consent_at: '' });
  expect(await count('website_inquiries')).toBe(1); expect(await count('website_inquiry_events')).toBe(1); expect(await count('lead_mail')).toBe(0);
  expect(await db.prepare("SELECT total FROM funnel_counts WHERE event='contact_saved'").first()).toMatchObject({ total: 1 });
  expect(fetch).not.toHaveBeenCalled(); expect(identity).not.toHaveBeenCalled();
});
it('notifies staff, never the customer, when permission is given', async () => {
  const v = values({ contactConsent: true }); expect((await call(v)).status).toBe(200);
  expect((await db.prepare('SELECT consent_at FROM website_inquiries').first<{ consent_at: string }>())?.consent_at).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
  const sent = JSON.parse(String(vi.mocked(fetch).mock.calls[0]![1]?.body));
  expect(sent.to).toEqual(['austin@myintelhome.com']); expect(sent.text).toContain('Home check started'); expect(sent.text).toContain(`item=${v.idempotencyKey}`);
});
it('requires a name and a valid email, and rejects unknown fields', async () => {
  for (const bad of [{ name: ' ' }, { email: '' }, { email: 'nope' }, { answers: { b1: 'no' } }, { contactConsent: 'yes' }]) expect((await call(values(bad))).status).toBe(400);
  expect(await count('website_inquiries')).toBe(0);
});
it('refuses other origins, rewrites, honeypot entries, disabled capture and repeated abuse', async () => {
  expect((await call(values(), 'https://evil.test')).status).toBe(403);
  expect((await call(values({ website: 'spam' }))).status).toBe(200); expect(await count('website_inquiries')).toBe(0);
  const v = values(); await call(v); expect((await call({ ...v, name: 'Someone Else' })).status).toBe(409);
  env.LEADS!.enabled = false; expect((await call(values())).status).toBe(503); env.LEADS!.enabled = true;
  let last = 200; for (let i = 0; i < 12; i++) last = (await call(values())).status; expect(last).toBe(429);
});
it('lists contacts for staff, blocks claiming without permission and lets staff clear them', async () => {
  const none = values(), yes = values({ contactConsent: true }); await call(none); await call(yes);
  const items = (await (await admin('/api/admin/website-inquiries')).json()).inquiries;
  expect(items.map((i: { id: string }) => i.id)).toEqual([yes.idempotencyKey, none.idempotencyKey]);
  expect((await admin(`/api/admin/website-inquiries/${none.idempotencyKey}`, 'PATCH', { action: 'claim' })).status).toBe(409);
  expect((await admin(`/api/admin/website-inquiries/${none.idempotencyKey}`, 'PATCH', { action: 'close' })).status).toBe(200);
  expect((await admin(`/api/admin/website-inquiries/${yes.idempotencyKey}`, 'PATCH', { action: 'close' })).status).toBe(409);
  expect((await admin(`/api/admin/website-inquiries/${yes.idempotencyKey}`, 'PATCH', { action: 'claim' })).status).toBe(200);
});
