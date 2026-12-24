import { portalUser } from '../../lib/portal-access.js';

export async function onRequestGet({ request, env }) {
  const user = await portalUser(request, env);
  return Response.json(user ? { authenticated: true, user } : { authenticated: false, revoked: true }, {
    status: user ? 200 : 401,
    headers: { 'Cache-Control': 'no-store' },
  });
}
