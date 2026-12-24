import { accessRow, can, forbidden, ownerAccess, portalUser, publicAccess, sameOrigin } from '../../lib/portal-access.js';
import { accessRole, EXTRA_PERMISSIONS, MEMBER_PERMISSIONS, OWNER_EMAIL, PERMISSION_LABELS } from '../../../shared/portal-permissions.js';

const fields = 'email, name, role, division, status, addedDate, access_role, access_grants, invited_by, accepted_at, access_revision';
const emailFrom = value => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validEmail = value => value.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
const response = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const error = (message, status) => response({ success: false, error: message }, status);

function mayManage(user, email, row) {
  if (!can(user, 'manage_access') || email === OWNER_EMAIL || email === user.email) return false;
  return user.accessRole === 'super_admin' || accessRole(email, row) !== 'admin';
}

function grantable(user) {
  return Object.keys(PERMISSION_LABELS).filter(key => can(user, key) && (key !== 'invite' || can(user, 'manage_access')));
}

function availableRoles(user) {
  if (user.accessRole === 'super_admin') return ['member', 'admin', 'custom'];
  return MEMBER_PERMISSIONS.every(key => can(user, key)) ? ['member', 'custom'] : ['custom'];
}

function pickAccess(user, data) {
  const role = data.role || 'member';
  if (!availableRoles(user).includes(role)) return null;
  const grants = data.grants ?? [];
  const allowed = grantable(user).filter(key => role === 'custom' || (role === 'member' && Object.hasOwn(EXTRA_PERMISSIONS, key)));
  if (!Array.isArray(grants) || grants.some(key => !allowed.includes(key))) return null;
  return { role, grants: JSON.stringify([...new Set(grants)]) };
}

function nameFrom(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 120) : fallback;
}

export async function onRequestGet({ request, env }) {
  const user = await portalUser(request, env);
  if (!can(user, 'invite') && !can(user, 'manage_access')) return forbidden();
  const manages = can(user, 'manage_access');
  const query = `SELECT ${fields} FROM allowed_users WHERE LOWER(email) <> ?`;
  const order = ' ORDER BY CASE status WHEN \'Invited\' THEN 0 WHEN \'Active\' THEN 1 ELSE 2 END, LOWER(email)';
  const statement = manages ? env.DB.prepare(query + order).bind(OWNER_EMAIL)
    : env.DB.prepare(query + ' AND invited_by = ?' + order).bind(OWNER_EMAIL, user.email);
  const { results } = await statement.all();
  const members = results.map(row => ({ ...publicAccess(row), editable: mayManage(user, row.email.toLowerCase(), row) }));
  if (manages) members.unshift({ ...ownerAccess(), editable: false });
  return response({ members, roles: availableRoles(user),
    grantable: grantable(user), canInvite: can(user, 'invite') });
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return forbidden();
  const user = await portalUser(request, env);
  if (!can(user, 'invite')) return forbidden();
  const data = await request.json().catch(() => ({})) || {};
  const email = emailFrom(data.email);
  if (!validEmail(email)) return error('Enter the email address they use for Google sign-in.', 400);
  if (email === OWNER_EMAIL || email === user.email) return error('This account already has access.', 409);
  const selection = pickAccess(user, data);
  if (!selection) return forbidden('You cannot give one or more of those permissions.');
  const name = nameFrom(data.name, email.split('@')[0]);
  const date = new Date().toISOString();
  const existing = await accessRow(env.DB, email);
  let result;
  if (existing) {
    if (existing.status !== 'Disabled') return error('This email already has an invite or portal access.', 409);
    if (!mayManage(user, email, existing)) return forbidden();
    result = await env.DB.prepare(`UPDATE allowed_users SET name=?, access_role=?, access_grants=?, status='Invited',
      invited_by=?, addedDate=?, accepted_at=NULL, access_revision=access_revision+1
      WHERE email=? AND status='Disabled' AND access_revision=?`)
      .bind(name, selection.role, selection.grants, user.email, date, existing.email, existing.access_revision).run();
  } else {
    result = await env.DB.prepare(`INSERT INTO allowed_users (email, name, role, status, addedDate, access_role, access_grants, invited_by)
      VALUES (?, ?, 'Member', 'Invited', ?, ?, ?, ?) ON CONFLICT DO NOTHING`)
      .bind(email, name, date, selection.role, selection.grants, user.email).run();
  }
  if (!result.meta.changes) return error('This invite changed. Refresh the list and try again.', 409);
  return response({ success: true }, 201);
}

export async function onRequestPatch({ request, env }) {
  if (!sameOrigin(request)) return forbidden();
  const user = await portalUser(request, env);
  if (!can(user, 'manage_access')) return forbidden();
  const data = await request.json().catch(() => ({})) || {};
  const email = emailFrom(data.email);
  const row = validEmail(email) && await accessRow(env.DB, email);
  if (!row || row.status === 'Disabled') return error('This member or invite could not be found.', 404);
  if (!mayManage(user, email, row)) return forbidden();
  const selection = pickAccess(user, data);
  if (!selection) return forbidden('You cannot give one or more of those permissions.');
  const result = await env.DB.prepare(`UPDATE allowed_users SET name=?, access_role=?, access_grants=?, access_revision=access_revision+1
    WHERE email=? AND status <> 'Disabled' AND access_revision=?`)
    .bind(nameFrom(data.name, row.name), selection.role, selection.grants, row.email, data.revision ?? -1).run();
  return result.meta.changes ? response({ success: true }) : error('Access changed. Refresh the list and try again.', 409);
}

export async function onRequestDelete({ request, env }) {
  if (!sameOrigin(request)) return forbidden();
  const user = await portalUser(request, env);
  if (!can(user, 'manage_access')) return forbidden();
  const data = await request.json().catch(() => ({})) || {};
  const email = emailFrom(data.email);
  const row = validEmail(email) && await accessRow(env.DB, email);
  if (!row || row.status === 'Disabled') return error('This member or invite could not be found.', 404);
  if (!mayManage(user, email, row)) return forbidden();
  if (data.revision !== row.access_revision) return error('Access changed. Refresh the list and try again.', 409);
  const [changed] = await env.DB.batch([
    env.DB.prepare("UPDATE allowed_users SET status = 'Disabled', access_revision = access_revision + 1 WHERE email=? AND access_revision=?")
      .bind(row.email, data.revision),
    env.DB.prepare(`DELETE FROM sessions WHERE LOWER(email)=? AND EXISTS (
      SELECT 1 FROM allowed_users WHERE email=? AND status='Disabled' AND access_revision=?)`)
      .bind(email, row.email, data.revision + 1),
  ]);
  return changed.meta.changes ? response({ success: true }) : error('Access changed. Refresh the list and try again.', 409);
}
