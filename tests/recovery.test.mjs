import test from 'node:test';
import assert from 'node:assert/strict';
import { configure } from '../scripts/configure-recovery.mjs';

const env = { SUPABASE_PROJECT_REF: 'a'.repeat(20), SUPABASE_ACCESS_TOKEN: 'mock',
  PORTAL_ORIGIN: 'https://portal.example.org', SMTP_HOST: 'smtp.example.org',
  SMTP_PORT: '587', SMTP_USER: 'test', SMTP_PASS: 'mock', SMTP_FROM: 'test@example.org' };

test('preflight is read-only and apply preserves existing redirects', async () => {
  const calls = [];
  const request = async (_, options) => {
    calls.push(options);
    return Response.json({ external_email_enabled: true, uri_allow_list: 'https://existing.example.org' });
  };
  await configure(env, false, request);
  await configure(env, true, request);
  assert.deepEqual(calls.map(c => c.method), ['GET', 'GET', 'PATCH']);
  const body = JSON.parse(calls[2].body);
  assert.equal(body.uri_allow_list, 'https://existing.example.org,https://portal.example.org/reset-password');
  assert.ok(body.mailer_templates_recovery_content.includes('{{ .RedirectTo }}#token_hash={{ .TokenHash }}'));
  assert.equal(body.smtp_admin_email, env.SMTP_FROM);
});

test('rejects missing secrets, unsafe redirects and failed reads', async () => {
  await assert.rejects(configure({...env, SMTP_PASS: ''}), /Missing SMTP_PASS/);
  await assert.rejects(configure({...env, PORTAL_ORIGIN: 'http://example.org'}), /HTTPS/);
  await assert.rejects(configure(env, true, async () => new Response(null, {status: 403})), /HTTP 403/);
});
