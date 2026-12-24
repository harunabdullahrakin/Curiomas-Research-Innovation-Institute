import { clearFlow, finishLogin, redirectTo, secureCookie } from '../../../lib/amarauth.js';
import { callback } from './start.js';

const lifetime = 7 * 86400;

async function member(env, identity) {
  const email = identity.email;
  const director = (env.ADMIN_EMAIL || 'harunabdullahrakin@gmail.com').trim().toLowerCase();
  if (email === director) {
    return { name: identity.name || 'Harun Abdullah Rakin', role: 'Super Admin & Director', division: 'Institute Executive Council' };
  }
  const revoked = await env.DB.prepare("SELECT value_json FROM settings WHERE key = 'revoked_users'").first();
  if (revoked && JSON.parse(revoked.value_json).some(value => String(value).trim().toLowerCase() === email)) return null;
  const row = await env.DB.prepare('SELECT name, role, division, status FROM allowed_users WHERE LOWER(email) = ? LIMIT 1')
    .bind(email).first();
  if (row) return row.status === 'Active' ? row : null;
  const fallback = (env.ALLOWED_EMAILS || '').split(',').map(value => value.trim().toLowerCase());
  if (!fallback.includes(email)) return null;
  return { name: identity.name || email, role: 'Research Fellow', division: 'Scientific Division' };
}

export async function onRequestGet({ request, env }) {
  const clear = clearFlow();
  try {
    const identity = await finishLogin(request, env, callback(env));
    const access = await member(env, identity);
    if (!access) return redirectTo('/login?amarauth=denied', [clear]);
    const token = 'crii_aa_' + crypto.randomUUID() + crypto.randomUUID();
    const now = Date.now();
    const created = new Date(now).toISOString();
    const expires = new Date(now + lifetime * 1000).toISOString();
    const session = {
      email: identity.email, name: access.name || identity.name || identity.email,
      role: access.role, division: access.division, amarauthId: identity.sub,
      verified: true, authProvider: 'amarauth', loginAt: created,
    };
    await env.DB.prepare('INSERT INTO sessions (token, email, user_json, createdAt, expiresAt) VALUES (?, ?, ?, ?, ?)')
      .bind(token, identity.email, JSON.stringify(session), created, expires).run();
    return redirectTo('/portal', [clear, secureCookie('crii_session', token, lifetime)]);
  } catch {
    return redirectTo('/login?amarauth=failed', [clear]);
  }
}
