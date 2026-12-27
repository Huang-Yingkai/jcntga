import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export async function configure(env, apply = false, request = fetch) {
  for (const key of ['SUPABASE_PROJECT_REF', 'SUPABASE_ACCESS_TOKEN', 'PORTAL_ORIGIN',
    'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS', 'SMTP_FROM']) {
    if (!env[key]?.trim()) throw new Error('Missing ' + key);
  }
  if (!/^[a-z0-9]{20}$/.test(env.SUPABASE_PROJECT_REF)) throw new Error('Invalid project ref');
  const origin = new URL(env.PORTAL_ORIGIN);
  if (origin.protocol !== 'https:' || env.PORTAL_ORIGIN !== origin.origin)
    throw new Error('Expected HTTPS origin without trailing slash');
  if (!/^\d{1,5}$/.test(env.SMTP_PORT) || +env.SMTP_PORT < 1 || +env.SMTP_PORT > 65535)
    throw new Error('Invalid SMTP port');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(env.SMTP_FROM)) throw new Error('Invalid sender');

  const endpoint = 'https://api.supabase.com/v1/projects/' + env.SUPABASE_PROJECT_REF + '/config/auth';
  async function authConfig(method, body) {
    const res = await request(endpoint, {
      method, redirect: 'error',
      headers: { Authorization: 'Bearer ' + env.SUPABASE_ACCESS_TOKEN, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    if (!res.ok) throw new Error('Auth config ' + method + ' failed: HTTP ' + res.status);
    if (method === 'GET') return res.json();
  }
  const current = await authConfig('GET');
  if (current.external_email_enabled !== true) throw new Error('Enable email authentication first');
  if (typeof current.uri_allow_list !== 'string') throw new Error('Cannot read redirect list');
  const redirects = new Set(current.uri_allow_list.split(',').map(s => s.trim()).filter(Boolean));
  redirects.add(origin.origin + '/reset-password');
  const config = {
    smtp_host: env.SMTP_HOST, smtp_port: env.SMTP_PORT, smtp_user: env.SMTP_USER,
    smtp_pass: env.SMTP_PASS, smtp_admin_email: env.SMTP_FROM, smtp_sender_name: 'JCNTGA',
    uri_allow_list: [...redirects].join(','),
    mailer_templates_recovery_content: readFileSync(new URL('../supabase/templates/recovery.html', import.meta.url), 'utf8'),
  };
  if (apply) await authConfig('PATCH', config);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const apply = process.argv[2] === '--apply';
  try {
    await configure(process.env, apply);
    console.log(apply ? 'Auth settings submitted. Verify delivery before activation.' : 'Preflight passed. No changes made.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
