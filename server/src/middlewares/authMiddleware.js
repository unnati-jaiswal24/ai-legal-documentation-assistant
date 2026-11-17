import jwt from "jsonwebtoken";
import { prisma } from "../lib/db.js";

const JWT_SECRET = process.env.JWT_SECRET || "saraldocs_dev_jwt_secret_change_in_prod_2026";
export const AUTH_COOKIE_NAME = "saraldocs_token";

/**
 * Authentication middleware to verify JWT tokens from HttpOnly cookie or Authorization Bearer header.
 */
export async function requireAuth(req, res, next) {
  try {
    // 1. Check HttpOnly cookie first
    let token = req.cookies?.[AUTH_COOKIE_NAME];

    // 2. Fallback to Authorization: Bearer <token>
    if (!token) {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith("Bearer ")) {
        token = authHeader.split(" ")[1];
      }
    }

    if (!token) {
      return res.status(401).json({ error: "Authentication required. Please sign in." });
    }

    const decoded = jwt.verify(token, JWT_SECRET);

    const user = await prisma.user.findUnique({
      where: { userId: decoded.userId },
      include: {
        userRoles: {
          include: { role: true },
        },
      },
    });

    if (!user) {
      return res.status(401).json({ error: "User session is invalid or user no longer exists." });
    }

    req.user = {
      id: user.userId,
      fullName: user.fullName,
      email: user.email,
      languageCode: user.languageCode,
      roles: user.userRoles.map((ur) => ur.role.roleName),
    };

    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") {
      return res.status(401).json({ error: "Session expired. Please sign in again." });
    }
    return res.status(401).json({ error: "Invalid token. Please sign in again." });
  }
}

/**
 * Generates signed JWT for a user.
 */
export function signToken(user) {
  return jwt.sign(
    { userId: user.userId, email: user.email },
    JWT_SECRET,
    { expiresIn: process.env.ACCESS_TOKEN_TTL || "7d" }
  );
}

/**
 * Sets HttpOnly, SameSite, Secure cookie on response.
 */
export function setAuthCookie(res, token) {
  const isProduction = process.env.NODE_ENV === "production";
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "strict" : "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });
}

/**
 * Clears HttpOnly authentication cookie.
 */
export function clearAuthCookie(res) {
  const isProduction = process.env.NODE_ENV === "production";
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "strict" : "lax",
    path: "/",
  });
}

