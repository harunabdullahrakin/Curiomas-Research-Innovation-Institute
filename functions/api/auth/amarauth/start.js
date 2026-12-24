import { redirectTo, startLogin } from '../../../lib/amarauth.js';

export const callback = env => new URL(env.AMARAUTH_CALLBACK_URL || 'https://www.curiomas.zone.id/api/auth/amarauth/callback');

export async function onRequestGet({ request, env }) {
  try { return await startLogin(request, env, callback(env)); }
  catch { return redirectTo('/login?amarauth=unavailable'); }
}
