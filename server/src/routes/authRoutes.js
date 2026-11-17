import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { prisma, audit } from "../lib/db.js";
import { requireAuth, signToken, setAuthCookie, clearAuthCookie } from "../middlewares/authMiddleware.js";

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 15, // max 15 requests per 15 minutes per IP
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many authentication attempts. Please try again in 15 minutes." },
  skip: () => process.env.NODE_ENV === "test",
});

const signupSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters"),
  email: z.string().trim().email("Invalid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  languageCode: z.string().default("en"),
});

const loginSchema = z.object({
  email: z.string().trim().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});

const updateMeSchema = z.object({
  fullName: z.string().trim().min(2).optional(),
  languageCode: z.string().optional(),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Invalid email address"),
});

const resetPasswordSchema = z.object({
  token: z.string().min(1, "Reset token is required"),
  newPassword: z.string().min(6, "Password must be at least 6 characters"),
});

export function createAuthRouter() {
  const router = Router();

  // POST /api/auth/signup
  router.post("/signup", authLimiter, async (req, res) => {
    const parse = signupSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid input" });
    }

    const { fullName, email, password, languageCode } = parse.data;

    try {
      const existing = await prisma.user.findUnique({ where: { email } });
      if (existing) {
        return res.status(409).json({ error: "An account with this email already exists." });
      }

      // Ensure language exists or fallback to 'en'
      const lang = await prisma.language.findUnique({ where: { languageCode } });
      const validLang = lang ? languageCode : "en";

      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(password, salt);

      // Default role CLIENT
      let clientRole = await prisma.role.findUnique({ where: { roleName: "CLIENT" } });
      if (!clientRole) {
        clientRole = await prisma.role.create({ data: { roleName: "CLIENT" } });
      }

      const user = await prisma.user.create({
        data: {
          fullName,
          email,
          passwordHash,
          languageCode: validLang,
          userRoles: {
            create: [{ roleId: clientRole.roleId }],
          },
        },
      });

      await audit(prisma, user.userId, "USER_SIGNUP", "User", user.userId);

      const token = signToken(user);
      setAuthCookie(res, token);
      return res.status(201).json({
        token,
        user: {
          id: user.userId,
          fullName: user.fullName,
          email: user.email,
          preferredLanguage: user.languageCode,
          roles: ["CLIENT"],
        },
      });
    } catch (err) {
      console.error("Signup error:", err);
      return res.status(500).json({ error: "Could not create account. Please try again." });
    }
  });

  // POST /api/auth/login
  router.post("/login", authLimiter, async (req, res) => {
    const parse = loginSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid input" });
    }

    const { email, password } = parse.data;

    try {
      const user = await prisma.user.findUnique({
        where: { email },
        include: {
          userRoles: {
            include: { role: true },
          },
        },
      });

      if (!user) {
        return res.status(401).json({ error: "Invalid email or password." });
      }

      const isMatch = await bcrypt.compare(password, user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ error: "Invalid email or password." });
      }

      await audit(prisma, user.userId, "USER_LOGIN", "User", user.userId);

      const token = signToken(user);
      setAuthCookie(res, token);
      return res.json({
        token,
        user: {
          id: user.userId,
          fullName: user.fullName,
          email: user.email,
          preferredLanguage: user.languageCode,
          roles: user.userRoles.map((ur) => ur.role.roleName),
        },
      });
    } catch (err) {
      console.error("Login error:", err);
      return res.status(500).json({ error: "Login failed. Please try again." });
    }
  });

  // GET /api/me
  router.get("/me", requireAuth, async (req, res) => {
    return res.json({
      user: {
        id: req.user.id,
        fullName: req.user.fullName,
        email: req.user.email,
        preferredLanguage: req.user.languageCode,
        roles: req.user.roles,
      },
    });
  });

  // PUT /api/me
  router.put("/me", requireAuth, async (req, res) => {
    const parse = updateMeSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid input" });
    }

    try {
      const updated = await prisma.user.update({
        where: { userId: req.user.id },
        data: {
          ...(parse.data.fullName ? { fullName: parse.data.fullName } : {}),
          ...(parse.data.languageCode ? { languageCode: parse.data.languageCode } : {}),
        },
      });

      return res.json({
        user: {
          id: updated.userId,
          fullName: updated.fullName,
          email: updated.email,
          preferredLanguage: updated.languageCode,
          roles: req.user.roles,
        },
      });
    } catch (err) {
      console.error("Update user error:", err);
      return res.status(500).json({ error: "Failed to update profile." });
    }
  });

  // POST /api/auth/logout
  router.post("/logout", async (req, res) => {
    try {
      if (req.user?.id) {
        await audit(prisma, req.user.id, "USER_LOGOUT", "User", req.user.id);
      }
    } catch {
      // ignore audit logging error on logout
    }
    clearAuthCookie(res);
    return res.json({ ok: true, message: "Logged out successfully" });
  });

  // POST /api/auth/forgot-password
  router.post("/forgot-password", authLimiter, async (req, res) => {
    const parse = forgotPasswordSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid email" });
    }

    const { email } = parse.data;

    try {
      const user = await prisma.user.findUnique({ where: { email } });
      if (!user) {
        // Return generic success to prevent account enumeration
        return res.json({
          ok: true,
          message: "If an account with that email exists, password reset instructions have been generated.",
        });
      }

      // Deriving secret from JWT_SECRET + user.passwordHash ensures single-use & instant invalidation
      const jwtSecret = process.env.JWT_SECRET || "saraldocs_dev_jwt_secret_change_in_prod_2026";
      const resetSecret = `${jwtSecret}_${user.passwordHash}`;
      const resetToken = jwt.sign(
        { userId: user.userId, email: user.email, purpose: "password_reset" },
        resetSecret,
        { expiresIn: "15m" }
      );

      await audit(prisma, user.userId, "PASSWORD_RESET_REQUESTED", "User", user.userId);

      return res.json({
        ok: true,
        message: "If an account with that email exists, password reset instructions have been generated.",
        ...(process.env.NODE_ENV !== "production"
          ? {
              devResetToken: resetToken,
              devResetUrl: `/auth?resetToken=${resetToken}`,
            }
          : {}),
      });
    } catch (err) {
      console.error("Forgot password error:", err);
      return res.status(500).json({ error: "Failed to process password reset request." });
    }
  });

  // POST /api/auth/reset-password
  router.post("/reset-password", authLimiter, async (req, res) => {
    const parse = resetPasswordSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid input" });
    }

    const { token, newPassword } = parse.data;

    try {
      let decoded;
      try {
        decoded = jwt.decode(token);
        if (!decoded || !decoded.userId || decoded.purpose !== "password_reset") {
          throw new Error("Invalid reset token payload");
        }
      } catch {
        return res.status(400).json({ error: "Invalid or expired password reset link." });
      }

      const user = await prisma.user.findUnique({ where: { userId: decoded.userId } });
      if (!user) {
        return res.status(400).json({ error: "Invalid or expired password reset link." });
      }

      const jwtSecret = process.env.JWT_SECRET || "saraldocs_dev_jwt_secret_change_in_prod_2026";
      const resetSecret = `${jwtSecret}_${user.passwordHash}`;

      try {
        jwt.verify(token, resetSecret);
      } catch {
        return res.status(400).json({ error: "This password reset link is invalid or has already been used." });
      }

      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(newPassword, salt);

      await prisma.user.update({
        where: { userId: user.userId },
        data: { passwordHash },
      });

      await audit(prisma, user.userId, "PASSWORD_RESET_COMPLETED", "User", user.userId);

      return res.json({
        ok: true,
        message: "Password updated successfully. You can now sign in with your new password.",
      });
    } catch (err) {
      console.error("Reset password error:", err);
      return res.status(500).json({ error: "Failed to reset password." });
    }
  });

  return router;
}

