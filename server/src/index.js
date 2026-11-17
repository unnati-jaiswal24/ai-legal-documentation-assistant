import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { prisma } from "./lib/db.js";
import { createAiRouter } from "./routes/aiRoutes.js";
import { createAuthRouter } from "./routes/authRoutes.js";
import { createTemplateRouter } from "./routes/templateRoutes.js";
import { createDraftRouter } from "./routes/draftRoutes.js";
import { createConsultationRouter } from "./routes/consultationRoutes.js";
import { createReviewRouter } from "./routes/reviewRoutes.js";

import { createStudioRouter, createLegalReviewRouter } from "./routes/studioRoutes.js";

const app = express();

// Security and CORS
app.use(helmet({ crossOriginResourcePolicy: false }));

const isProduction = process.env.NODE_ENV === "production";
const allowedOrigins = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  process.env.CLIENT_URL,
].filter(Boolean));

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
      if (!origin) return callback(null, true);

      if (allowedOrigins.has(origin)) {
        return callback(null, true);
      }

      // Allow any local dev port in development only
      if (!isProduction && (origin.startsWith("http://localhost:") || origin.startsWith("http://127.0.0.1:"))) {
        return callback(null, true);
      }

      return callback(new Error(`CORS blocked: Origin ${origin} is not allowed`));
    },
    credentials: true,
  })
);

// Global API rate limiting
const globalApiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 1000, // max 1000 requests per 15 mins per IP
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === "test",
});
app.use("/api", globalApiLimiter);

app.use(cookieParser());
app.use(express.json());

// API Routers
app.use("/api/admin", createStudioRouter());
app.use("/api/legal-review", createLegalReviewRouter());
const authRouter = createAuthRouter();
app.use("/api/auth", authRouter);
app.use("/api", authRouter); // Exposes /api/me and /api/me PUT directly
app.use("/api/ai", createAiRouter()); // AI drafting and explanations
app.use("/api", createTemplateRouter()); // /api/document-types, /api/templates
app.use("/api/drafts", createDraftRouter()); // /api/drafts, /api/drafts/:id, etc.
app.use("/api", createConsultationRouter()); // /api/experts, /api/consultations
app.use("/api", createReviewRouter()); // /api/students, /api/review-requests, /api/notifications

// Health check endpoint
app.get("/health", async (_req, res) => {
  try {
    const [templatesCount, clausesCount, usersCount] = await Promise.all([
      prisma.template.count(),
      prisma.clause.count(),
      prisma.user.count(),
    ]);
    res.json({
      ok: true,
      database: "connected",
      templates: templatesCount,
      clauses: clausesCount,
      users: usersCount,
      schema: "4NF v2",
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      database: "disconnected",
      error: err.message,
    });
  }
});

// Static Client Build Serving (for Production & Containerized Deployments)
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDistPath = path.resolve(__dirname, "../../client/dist");

if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));

  // SPA fallback for frontend client routing (ignoring /api and /health)
  app.get(/^(?!\/(api|health)).*$/, (_req, res) => {
    res.sendFile(path.join(clientDistPath, "index.html"));
  });
}

// Centralized JSON Error Handler
app.use((err, _req, res, _next) => {
  console.error("Unhandled API error:", err);
  const status = typeof err.status === "number" && err.status >= 400 && err.status < 600 ? err.status : 500;
  const message = process.env.NODE_ENV === "production" && status === 500
    ? "Internal server error"
    : err.message || "An unexpected error occurred.";
  res.status(status).json({ error: message });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`⚖️  SaralDocs 4NF API running on http://localhost:${PORT}`);
});
