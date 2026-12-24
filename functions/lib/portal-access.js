import { readCookie } from './amarauth.js';
import { OWNER_EMAIL, accessRole, can, effectivePermissions, roleLabel, selectedPermissions } from '../../shared/portal-permissions.js';

export { can };

const fields = 'email, name, role, division, status, addedDate, access_role, access_grants, invited_by, accepted_at, access_revision';

export function accessRow(db, email) {
  return db.prepare(`SELECT ${fields} FROM allowed_users WHERE LOWER(email) = ? LIMIT 1`).bind(email).first();
}

function storedGrants(value, role) {
  try { return selectedPermissions(JSON.parse(value || '[]'), role); }
  catch { return []; }
}

export function publicAccess(row) {
  const email = row.email.toLowerCase();
  const role = accessRole(email, row);
  const grants = storedGrants(row.access_grants, role);
  if (!row.access_role && /coordinator/i.test(row.role || '') && !grants.includes('admissions')) grants.push('admissions');
  return {
    email, name: row.name || email, role: roleLabel(role), accessRole: role,
    title: row.role, division: row.division, status: row.status, invitedBy: row.invited_by,
    invitedAt: row.invited_by ? row.addedDate : null, acceptedAt: row.accepted_at,
    revision: row.access_revision ?? 0, grants, permissions: effectivePermissions(role, grants),
  };
}

export function ownerAccess(name = 'Harun Abdullah Rakin') {
  return {
    email: OWNER_EMAIL, name, role: 'Super Admin', accessRole: 'super_admin', title: 'Director',
    division: 'Institute Executive Council', status: 'Active',
    permissions: effectivePermissions('super_admin'),
  };
}

async function environmentMember(env, email, name) {
  const permitted = (env.ALLOWED_EMAILS || '').split(',').some(value => value.trim().toLowerCase() === email);
  if (!permitted) return null;
  const revoked = await env.DB.prepare("SELECT value_json FROM settings WHERE key = 'revoked_users'").first();
  if (revoked && JSON.parse(revoked.value_json).some(value => String(value).trim().toLowerCase() === email)) return null;
  return publicAccess({ email, name, role: 'Member', status: 'Active', access_role: 'member' });
}

export async function accountAccess(env, email, name, acceptInvite = false) {
  if (email === OWNER_EMAIL) return ownerAccess(name);
  let row = await accessRow(env.DB, email);
  if (!row) return environmentMember(env, email, name);
  if (acceptInvite && row.status === 'Invited') {
    await env.DB.prepare(`UPDATE allowed_users SET status = 'Active', accepted_at = ?, access_revision = access_revision + 1
      WHERE email = ? AND status = 'Invited' AND access_revision = ?`)
      .bind(new Date().toISOString(), row.email, row.access_revision).run();
    row = await accessRow(env.DB, email);
  }
  return row?.status === 'Active' ? publicAccess(row) : null;
}

export async function portalUser(request, env) {
  if (!env.DB) return null;
  const auth = request.headers.get('Authorization') || '';
  const cookie = readCookie(request, 'crii_session');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : request.headers.get('X-Auth-Token');
  const token = cookie.startsWith('crii_aa_') ? cookie : bearer || cookie;
  if (!token || token.length > 4096) return null;
  const row = await env.DB.prepare('SELECT email, user_json FROM sessions WHERE token = ? AND expiresAt > ? LIMIT 1')
    .bind(token, new Date().toISOString()).first();
  if (!row?.email) return null;
  const session = JSON.parse(row.user_json);
  const access = await accountAccess(env, row.email.trim().toLowerCase(), session.name);
  if (!access) return null;
  return { ...session, ...access };
}

export function sameOrigin(request) {
  return request.headers.get('Origin') === new URL(request.url).origin;
}

export function forbidden(message = 'You do not have permission for this action.') {
  return Response.json({ success: false, error: message }, {
    status: 403, headers: { 'Cache-Control': 'no-store' },
  });
}
