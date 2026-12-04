// One workspace per account; normalize legacy cached responses during rollout.
export function normalizeAuthUser(user) {
  if (!user) return null;
  const roles = [...new Set((Array.isArray(user.roles) ? user.roles : user.role ? [user.role] : []).map(role => role === 'LAW_STUDENT' ? 'EXPERT' : role))];
  const role = ['ADMIN', 'EXPERT', 'CLIENT'].find(value => roles.includes(value)) || 'CLIENT';
  return { ...user, roles: roles.includes(role) ? [role] : [], role };
}
