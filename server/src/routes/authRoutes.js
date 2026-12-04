import{requestPasswordReset,consumePasswordReset}from'../services/passwordRecoveryService.js';
import {log} from '../observability/logger.js';
import { tokenResponse,createAuthMiddleware } from '../middlewares/authMiddleware.js';
import { Router } from "express";
import bcrypt from "bcryptjs";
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
  password: z.string().min(process.env.NODE_ENV==='production'?12:6, "Password does not meet the minimum length").refine(v=>Buffer.byteLength(v,'utf8')<=72,'Password must be at most 72 UTF-8 bytes.'),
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

export function createAuthRouter({db=prisma,authenticate=createAuthMiddleware({db}),recoveryEnv=process.env}={}) {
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

      if (!user || user.deletedAt) {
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

  router.post('/forgot-password',authLimiter,async(req,res)=>{
    const parsed=z.object({email:z.email().max(254)}).strict().safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:'Provide a valid email address.'});
    try{return res.status(202).json(await requestPasswordReset(parsed.data.email,{db,env:recoveryEnv}));}
    catch(e){log('error','reset_request_failed',{code:e.code||'reset_unavailable'});return res.status(e.status||503).json({error:e.status?e.message:'Password recovery is temporarily unavailable.',code:e.code||'reset_unavailable'});}
  });
  router.post('/reset-password',authLimiter,async(req,res)=>{
    const parsed=z.object({token:z.string().regex(/^[a-f0-9]{64}$/),newPassword:z.string().min(12).refine(v=>Buffer.byteLength(v,'utf8')<=72)}).strict().safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:'Provide a valid reset token and a password of at least 12 characters (at most 72 UTF-8 bytes).'});
    try{const result=await consumePasswordReset(parsed.data.token,parsed.data.newPassword,{db,env:recoveryEnv});clearAuthCookie(res);return res.json(result);}
    catch(e){log('error','reset_failed',{code:e.code||'reset_unavailable'});return res.status(e.status||503).json({error:e.status?e.message:'Password recovery is temporarily unavailable.',code:e.code||'reset_unavailable'});}
  });

  return router;
}

