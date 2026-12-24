export const OWNER_EMAIL = 'harunabdullahrakin@gmail.com';

export const MEMBER_PERMISSIONS = ['editorial', 'research', 'academics', 'media'];
export const EXTRA_PERMISSIONS = {
  roster: 'Manage researchers and team members',
  admissions: 'Review applications and manage recruitment',
  settings: 'Change institute and website settings',
  invite: 'Invite new members',
};
export const PERMISSION_LABELS = {
  editorial: 'Edit and publish articles',
  research: 'Manage research divisions and datasets',
  academics: 'Manage academic resources',
  media: 'Upload and manage media',
  ...EXTRA_PERMISSIONS,
};
const ADMIN_PERMISSIONS = [...MEMBER_PERMISSIONS, ...Object.keys(EXTRA_PERMISSIONS), 'manage_access'];
const OWNER_PERMISSIONS = [...ADMIN_PERMISSIONS, 'system'];

export function accessRole(email, row) {
  if (email.toLowerCase() === OWNER_EMAIL) return 'super_admin';
  if (row?.access_role) return ['admin', 'custom'].includes(row.access_role) ? row.access_role : 'member';
  return /^(super admin|institute admin|admin(?:istrator)?)(?:\b|$)/i.test(row?.role || '') ? 'admin' : 'member';
}

export function selectedPermissions(value, role = 'member') {
  const labels = role === 'custom' ? PERMISSION_LABELS : EXTRA_PERMISSIONS;
  return Array.isArray(value) ? [...new Set(value.filter(key => Object.hasOwn(labels, key)))] : [];
}

export function effectivePermissions(role, grants = []) {
  if (role === 'super_admin') return OWNER_PERMISSIONS;
  if (role === 'admin') return ADMIN_PERMISSIONS;
  if (role === 'custom') return selectedPermissions(grants, role);
  return [...MEMBER_PERMISSIONS, ...selectedPermissions(grants)];
}

export function can(user, permission) {
  return user?.permissions?.includes(permission) === true;
}

export function roleLabel(role) {
  return role === 'super_admin' ? 'Super Admin' : role === 'admin' ? 'Admin' : role === 'custom' ? 'Custom permissions' : 'Member';
}
