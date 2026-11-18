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

import {validateProductionConfig} from './security/productionConfig.js';
import {requestSecurity,allowedOrigins} from './security/requestSecurity.js';
import {observeHttp} from './observability/http.js';
import {log} from './observability/logger.js';
import {metricsSnapshot} from './observability/metrics.js';
import {requireAuth} from './middlewares/authMiddleware.js';
import {requireRole} from './middlewares/roleMiddleware.js';
validateProductionConfig();
export const app = express();
app.disable('x-powered-by');
app.set('trust proxy',Number(process.env.TRUST_PROXY_HOPS||0));
app.use(observeHttp);

// Security and CORS
app.use(helmet({ crossOriginResourcePolicy: false }));

const isProduction = process.env.NODE_ENV === "production";
const origins = allowedOrigins();

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
      if (!origin) return callback(null, true);

      if (origins.has(origin)) {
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
app.use(express.json({limit:'128kb'}));
app.use('/api',requestSecurity());
app.get('/api/metrics',requireAuth,requireRole('ADMIN'),(_req,res)=>res.json(metricsSnapshot()));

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

// Health checks expose availability, never private record counts or database errors.
app.get('/health',(_req,res)=>res.json({ok:true}));
app.get('/ready',async(_req,res)=>{try{await prisma.$queryRaw`SELECT 1`;return res.json({ok:true,database:'connected'});}catch{return res.status(503).json({ok:false});}});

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
  log('error','request_failed',{requestId:_req.requestId,code:err.code||'internal_error'});
  const status = typeof err.status === "number" && err.status >= 400 && err.status < 600 ? err.status : 500;
  const message = process.env.NODE_ENV === "production" && status === 500
    ? "Internal server error"
    : err.message || "An unexpected error occurred.";
  res.status(status).json({ error: message });
});

const PORT = process.env.PORT || 4000;
const server=app.listen(PORT, () => {
  log('info','server_started',{port:Number(PORT)});
});

for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{server.close(async()=>{await prisma.$disconnect();process.exit(0);});setTimeout(()=>process.exit(1),10000).unref();});
