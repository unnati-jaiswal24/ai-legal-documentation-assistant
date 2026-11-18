import {log} from '../observability/logger.js';
import { tokenResponse,jwtSecret,createAuthMiddleware } from '../middlewares/authMiddleware.js';
import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import rateLimit from "express-rate-limit";
import { prisma, audit } from "../lib/db.js";
import { signToken, setAuthCookie, clearAuthCookie } from "../middlewares/authMiddleware.js";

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
  password: z.string().min(process.env.NODE_ENV==='production'?12:6, "Password does not meet the minimum length"),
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
  newPassword: z.string().min(process.env.NODE_ENV==='production'?12:6, "Password does not meet the minimum length"),
});

export function createAuthRouter({db=prisma,authenticate=createAuthMiddleware({db})}={}) {
  const router = Router();

  // POST /api/auth/signup
  router.post("/signup", authLimiter, async (req, res) => {
    const parse = signupSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid input" });
    }

    const { fullName, email, password, languageCode } = parse.data;

    try {
      const existing = await db.user.findUnique({ where: { email } });
      if (existing) {
        return res.status(409).json({ error: "An account with this email already exists." });
      }

      // Ensure language exists or fallback to 'en'
      const lang = await db.language.findUnique({ where: { languageCode } });
      const validLang = lang ? languageCode : "en";

      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(password, salt);

      // Default role CLIENT
      let clientRole = await db.role.findUnique({ where: { roleName: "CLIENT" } });
      if (!clientRole) {
        clientRole = await db.role.create({ data: { roleName: "CLIENT" } });
      }

      const user = await db.user.create({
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

      await audit(db, user.userId, "USER_SIGNUP", "User", user.userId);

      const token = signToken(user);
      setAuthCookie(res, token);
      return res.status(201).json({
        ...tokenResponse(req,token),
        user: {
          id: user.userId,
          fullName: user.fullName,
          email: user.email,
          preferredLanguage: user.languageCode,
          roles: ["CLIENT"],
        },
      });
    } catch (err) {
      log('error',"Signup error:",{code:err.code||'request_failed'});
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
      const user = await db.user.findUnique({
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

      await audit(db, user.userId, "USER_LOGIN", "User", user.userId);

      const token = signToken(user);
      setAuthCookie(res, token);
      return res.json({
        ...tokenResponse(req,token),
        user: {
          id: user.userId,
          fullName: user.fullName,
          email: user.email,
          preferredLanguage: user.languageCode,
          roles: user.userRoles.map((ur) => ur.role.roleName),
        },
      });
    } catch (err) {
      log('error',"Login error:",{code:err.code||'request_failed'});
      return res.status(500).json({ error: "Login failed. Please try again." });
    }
  });

  // GET /api/me
  router.get("/me", authenticate, async (req, res) => {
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
  router.put("/me", authenticate, async (req, res) => {
    const parse = updateMeSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid input" });
    }

    try {
      const updated = await db.user.update({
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
      log('error',"Update user error:",{code:err.code||'request_failed'});
      return res.status(500).json({ error: "Failed to update profile." });
    }
  });

  // POST /api/auth/logout
  router.post("/logout", authenticate, async (req, res) => {
    try {
      if (req.user?.id) {
        await db.user.update({where:{userId:req.user.id},data:{sessionVersion:{increment:1}}});
        await audit(db, req.user.id, "USER_LOGOUT", "User", req.user.id);
      }
    } catch {
      clearAuthCookie(res);return res.status(503).json({error:'Server session revocation could not be confirmed. Please retry.'});
    }
    clearAuthCookie(res);
    return res.json({ ok: true, message: "Logged out successfully" });
  });

  // POST /api/auth/forgot-password
  router.post("/forgot-password", authLimiter, async (req, res) => {
    if(process.env.NODE_ENV==='production')return res.status(503).json({error:'Password recovery is not enabled until secure delivery is configured. Contact the administrator.',code:'reset_delivery_unconfigured'});
    const parse = forgotPasswordSchema.safeParse(req.body);
    if (!parse.success) {
      return res.status(400).json({ error: parse.error.issues[0]?.message || "Invalid email" });
    }

    const { email } = parse.data;

    try {
      const user = await db.user.findUnique({ where: { email } });
      if (!user) {
        // Return generic success to prevent account enumeration
        return res.json({
          ok: true,
          message: "If an account with that email exists, password reset instructions have been generated.",
        });
      }

      // Deriving secret from JWT_SECRET + user.passwordHash ensures single-use & instant invalidation
      const secret = jwtSecret();
      const resetSecret = `${secret}_${user.passwordHash}`;
      const resetToken = jwt.sign(
        { userId: user.userId, email: user.email, purpose: "password_reset" },
        resetSecret,
        { expiresIn: "15m" }
      );

      await audit(db, user.userId, "PASSWORD_RESET_REQUESTED", "User", user.userId);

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
      log('error',"Forgot password error:",{code:err.code||'request_failed'});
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

      const user = await db.user.findUnique({ where: { userId: decoded.userId } });
      if (!user) {
        return res.status(400).json({ error: "Invalid or expired password reset link." });
      }

      const secret = jwtSecret();
      const resetSecret = `${secret}_${user.passwordHash}`;

      try {
        jwt.verify(token, resetSecret);
      } catch {
        return res.status(400).json({ error: "This password reset link is invalid or has already been used." });
      }

      const salt = await bcrypt.genSalt(10);
      const passwordHash = await bcrypt.hash(newPassword, salt);

      await db.user.update({
        where: { userId: user.userId },
        data: { passwordHash,sessionVersion:{increment:1} },
      });

      await audit(db, user.userId, "PASSWORD_RESET_COMPLETED", "User", user.userId);

      return res.json({
        ok: true,
        message: "Password updated successfully. You can now sign in with your new password.",
      });
    } catch (err) {
      log('error',"Reset password error:",{code:err.code||'request_failed'});
      return res.status(500).json({ error: "Failed to reset password." });
    }
  });

  return router;
}

