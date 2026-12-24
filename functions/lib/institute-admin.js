import { readCookie } from './amarauth.js';

export async function instituteAdmin(request, env) {
  if (!env.DB) return null;
  const cookie = readCookie(request, 'crii_session');
  const rawAuth = request.headers.get('Authorization') || '';
  const bearer = rawAuth.startsWith('Bearer ') ? rawAuth.slice(7).trim() : '';
  const token = cookie.startsWith('crii_aa_') ? cookie : bearer || request.headers.get('X-Auth-Token') || cookie;
  if (!token || token.length > 4096) return null;
  if (request.method !== 'GET' && request.headers.get('Origin') !== new URL(request.url).origin) return null;
  const row = await env.DB.prepare('SELECT user_json FROM sessions WHERE token = ? AND expiresAt > ? LIMIT 1')
    .bind(token, new Date().toISOString()).first();
  if (!row) return null;
  const user = JSON.parse(row.user_json);
  const director = (env.ADMIN_EMAIL || 'harunabdullahrakin@gmail.com').trim().toLowerCase();
  const role = String(user.role || '').trim().toLowerCase();
  if (String(user.email || '').toLowerCase() === director || /^(?:super admin|administrator)(?:\b|$)/i.test(role)) return user;
  return null;
}

export const adminRequired = () => new Response(JSON.stringify({ success: false, error: 'Institute admin sign-in required.' }), {
  status: 403, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
});
