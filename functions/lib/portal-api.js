import { can, forbidden, portalUser, sameOrigin } from './portal-access.js';

function permissionFor(url, method) {
  const path = url.pathname.toLowerCase().replace(/\/+$/, '');
  const read = method === 'GET' || method === 'HEAD';
  if (/^\/api\/(sql|improvmx|ai-image)$/.test(path)) return 'system';
  if (path === '/api/settings') return read ? null : 'session';
  if (path === '/api/storage') return method === 'POST' ? 'optional' : 'media';
  if (path === '/api/upload') return 'media';
  if (path === '/api/applications') {
    if (method === 'POST' || (read && url.searchParams.get('action') === 'check_unique')) return null;
    return 'admissions';
  }
  if (/^\/api\/interns(?:\/|$)/.test(path)) return read ? 'optional' : 'roster';
  if (/^\/api\/posts(?:\/|$)/.test(path)) return read ? 'optional' : 'editorial';
  if (/^\/api\/datasets(?:\/|$)/.test(path)) return read ? null : 'research';
  if (path === '/api/academics') return read ? null : 'academics';
  return null;
}

export async function guardPortalApi(context, url) {
  const { request, env, data } = context;
  const method = request.method;
  const permission = permissionFor(url, method);
  if (!permission) return null;
  const read = method === 'GET' || method === 'HEAD';
  if (permission === 'optional' && read && !request.headers.has('Cookie') && !request.headers.has('Authorization')) return null;
  const user = await portalUser(request, env);
  data.portalUser = user;
  if (permission === 'optional') return read || sameOrigin(request) ? null : forbidden();
  if (!read && !sameOrigin(request)) return forbidden();
  if (permission === 'session' ? Boolean(user) : can(user, permission)) return null;
  return forbidden();
}
