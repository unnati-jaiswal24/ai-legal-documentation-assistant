export function requireAnyRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "Authentication required." });
    if (!roles.some((role) => req.user.roles?.includes(role))) return res.status(403).json({ error: "You do not have access to this workspace." });
    next();
  };
}
export const requireRole = (role) => requireAnyRole(role);

// Defense for new privileged browser writes; API clients without Origin use Bearer auth.
export function requireStudioOrigin(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.get("Origin");
  if (!origin) {
    if (req.get("Authorization")?.startsWith("Bearer ")) return next();
    return res.status(403).json({ error: "An allowed browser origin or API Bearer token is required." });
  }
  const allowed = new Set([process.env.CLIENT_URL, ...(process.env.NODE_ENV === "production" ? [] : ["http://localhost:5173", "http://127.0.0.1:5173"])].filter(Boolean));
  if (allowed.has(origin)) return next();
  return res.status(403).json({ error: "Untrusted request origin." });
}
