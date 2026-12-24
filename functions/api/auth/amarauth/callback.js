import { clearFlow, finishLogin, redirectTo, secureCookie } from '../../../lib/amarauth.js';
import { callback } from './start.js';
import { accountAccess } from '../../../lib/portal-access.js';

const lifetime = 7 * 86400;

export async function onRequestGet({ request, env }) {
  const clear = clearFlow();
  try {
    const identity = await finishLogin(request, env, callback(env));
    const access = await accountAccess(env, identity.email, identity.name, true);
    if (!access) return redirectTo('/login?amarauth=denied', [clear]);
    const token = 'crii_aa_' + crypto.randomUUID() + crypto.randomUUID();
    const now = Date.now();
    const created = new Date(now).toISOString();
    const expires = new Date(now + lifetime * 1000).toISOString();
    const session = {
      email: identity.email, name: access.name || identity.name || identity.email,
      role: access.role, division: access.division, accessRole: access.accessRole, amarauthId: identity.sub,
      verified: true, authProvider: 'amarauth', loginAt: created,
    };
    await env.DB.prepare('INSERT INTO sessions (token, email, user_json, createdAt, expiresAt) VALUES (?, ?, ?, ?, ?)')
      .bind(token, identity.email, JSON.stringify(session), created, expires).run();
    return redirectTo('/portal', [clear, secureCookie('crii_session', token, lifetime)]);
  } catch {
    return redirectTo('/login?amarauth=failed', [clear]);
  }
}
