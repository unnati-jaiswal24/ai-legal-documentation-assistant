// API users carry every granted role; choose a stable default workspace.
export function normalizeAuthUser(user) {
  if (!user) return null;
  const roles = Array.isArray(user.roles) ? user.roles : user.role ? [user.role] : [];
  const role = ['ADMIN', 'LAW_STUDENT', 'EXPERT', 'CLIENT'].find(value => roles.includes(value)) || 'CLIENT';
  return { ...user, roles, role };
}
