import { can, forbidden, portalUser, sameOrigin } from './portal-access.js';

export async function instituteAdmin(request, env) {
  if (request.method !== 'GET' && !sameOrigin(request)) return null;
  const user = await portalUser(request, env);
  return can(user, 'system') ? user : null;
}

export const adminRequired = () => forbidden('Super Admin sign-in required.');
