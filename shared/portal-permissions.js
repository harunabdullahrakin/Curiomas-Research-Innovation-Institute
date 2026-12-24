export const OWNER_EMAIL = 'harunabdullahrakin@gmail.com';

export const MEMBER_PERMISSIONS = ['editorial', 'research', 'academics', 'media'];
export const EXTRA_PERMISSIONS = {
  roster: 'Manage researchers and team members',
  admissions: 'Review applications and manage recruitment',
  settings: 'Change institute and website settings',
  invite: 'Invite new members',
};
const ADMIN_PERMISSIONS = [...MEMBER_PERMISSIONS, ...Object.keys(EXTRA_PERMISSIONS), 'manage_access'];
const OWNER_PERMISSIONS = [...ADMIN_PERMISSIONS, 'system'];

export function accessRole(email, row) {
  if (email.toLowerCase() === OWNER_EMAIL) return 'super_admin';
  if (row?.access_role) return row.access_role === 'admin' ? 'admin' : 'member';
  return /^(super admin|institute admin|admin(?:istrator)?)(?:\b|$)/i.test(row?.role || '') ? 'admin' : 'member';
}

export function extraPermissions(value) {
  return Array.isArray(value) ? [...new Set(value.filter(key => Object.hasOwn(EXTRA_PERMISSIONS, key)))] : [];
}

export function effectivePermissions(role, grants = []) {
  if (role === 'super_admin') return OWNER_PERMISSIONS;
  if (role === 'admin') return ADMIN_PERMISSIONS;
  return [...MEMBER_PERMISSIONS, ...extraPermissions(grants)];
}

export function can(user, permission) {
  return user?.permissions?.includes(permission) === true;
}

export function roleLabel(role) {
  return role === 'super_admin' ? 'Super Admin' : role === 'admin' ? 'Admin' : 'Member';
}
