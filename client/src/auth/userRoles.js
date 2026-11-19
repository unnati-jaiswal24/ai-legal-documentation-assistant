// API users carry every granted role; choose a stable default workspace.
export function normalizeAuthUser(user) {
  if (!user) return null;
  const roles = [...new Set((Array.isArray(user.roles) ? user.roles : user.role ? [user.role] : []).map(role => role === 'LAW_STUDENT' ? 'EXPERT' : role))];
  const role = ['ADMIN', 'EXPERT', 'CLIENT'].find(value => roles.includes(value)) || 'CLIENT';
  return { ...user, roles, role };
}
