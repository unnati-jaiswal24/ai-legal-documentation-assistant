import {log} from '../observability/logger.js';
import { preReviewVersion } from '../ai/services/preReviewService.js';
import { recommendClauses } from '../ai/services/clauseRecommendationService.js';
import { Router } from "express";
import { z } from "zod";
import { prisma } from '../lib/db.js';
import { requireAuth } from '../middlewares/authMiddleware.js';
import { loadAgreementDraft } from '../services/templateEngine.js';
import { pinnedClauseMaterial } from '../services/clauseVersionService.js';
import { intakeInputSchema } from '../ai/services/intakeService.js';
import { featureEnabled } from '../ai/config/modelConfig.js';
import { storeIntakeSuggestions } from '../services/fieldProvenanceService.js';
import { aiHealth } from '../ai/gateway/modelGateway.js';
import { explainQuestionnaireFields, explainSingleClause, intakeChat } from "../services/aiService.js";
import { generateDraftReport, reportInputSchema } from "../services/reportService.js";

const requestSchema = z.object({
  fieldKeys: z.array(z.string()).min(1).max(10),
  consent: z.literal(true),
}).strict();
const reportRequestSchema = reportInputSchema.extend({ consent: z.literal(true) }).strict();

const LIMIT = 10;
const WINDOW_MS = 60_000;
const REPORT_LIMIT = 5;
function requestSignal(req,res) {
  const controller=new AbortController();
  const abort=()=>{if(!res.writableEnded)controller.abort();cleanup();};
  const cleanup=()=>{req.off('aborted',abort);res.off('close',abort);res.off('finish',cleanup);};
  req.once('aborted',abort);res.once('close',abort);res.once('finish',cleanup);
  return controller.signal;
}


function isRateLimited(requestCounts, req, limit) {
  const clientKey = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const entry = requestCounts.get(clientKey);
  if (entry && now - entry.startedAt < WINDOW_MS && entry.count >= limit) return true;
  requestCounts.set(clientKey, entry && now - entry.startedAt < WINDOW_MS
    ? { startedAt: entry.startedAt, count: entry.count + 1 }
    : { startedAt: now, count: 1 });
  if (requestCounts.size > 500) {
    for (const [key, value] of requestCounts) {
      if (now - value.startedAt >= WINDOW_MS) requestCounts.delete(key);
    }
  }
  return false;
}

function statusFor(errorCode) {
  if (errorCode === "ai_overloaded") return 503;
  if (errorCode === "rate_limited") return 429;
  if (errorCode === "ai_disabled" || errorCode === "ai_not_configured") return 503;
  if (errorCode === "quota_exceeded") return 429;
  if (["invalid_input","input_too_large","personal_data_blocked","consent_required"].includes(errorCode)) return 400;
  if (["cloud_provider_disabled","model_not_available","ai_configuration_invalid","audit_unavailable"].includes(errorCode)) return 503;
  return 502;
}

export function createAiRouter({
  enabled = process.env.AI_GENERIC_EXPLANATIONS_ENABLED === "true" || (process.env.AI_GENERIC_EXPLANATIONS_ENABLED === undefined && process.env.ENABLE_DEV_AI_ROUTE === "true" && process.env.NODE_ENV === "development"),
  reportsEnabled = featureEnabled("AI_REPORT_GENERATION_ENABLED","GEMINI_REPORT_GENERATION_ENABLED"),
  db = prisma, authenticate = requireAuth, createIntake = intakeChat, explainClause = explainSingleClause, health = aiHealth, createRecommendations = recommendClauses, createPreReview = preReviewVersion,
  explainFields = explainQuestionnaireFields,
  createReport = generateDraftReport,
} = {}) {
  const router = Router();
  const requestCounts = new Map();
  const reportRequestCounts = new Map();
  router.use((_req,res,next)=>{res.setHeader("Cache-Control","private, no-store");next();});

  router.post("/report-content", async (req, res) => {
    if (!reportsEnabled) {
      return res.status(404).json({
        status: "unavailable",
        error: "AI report generation is not enabled for this server.",
        code: "ai_route_disabled",
      });
    }

    const parsed = reportRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        status: "unavailable",
        error: "Provide report details and explicit consent.",
        code: "invalid_input",
      });
    }
    if (isRateLimited(reportRequestCounts, req, REPORT_LIMIT)) {
      return res.status(429).json({
        status: "unavailable",
        error: "Too many report requests. Please wait a minute and try again.",
        code: "rate_limited",
      });
    }

    try {
      const { consent, ...input } = parsed.data;
      const result = await createReport(input, { consent, db, signal:requestSignal(req,res) });
      if (result.status !== "ready") {
        const code = result.errorCode || "provider_error";
        const message = {
          ai_disabled: "AI report generation is disabled.",
          ai_not_configured: "AI is not configured on the server.",
          quota_exceeded: "The AI service quota is temporarily unavailable.",
          timeout: "The AI service took too long to respond. Please retry.",
          invalid_provider_response: "The AI service returned an invalid report.",
          invalid_input: "The report details are invalid.",
        }[code] || "AI report generation is temporarily unavailable.";
        return res.status(statusFor(code)).json({ status: "unavailable", error: message, code });
      }
      return res.json({ status: "ready", report: result.report });
    } catch (error) {
      log('error',"AI report route failed unexpectedly", {
        name: error instanceof Error ? error.name : "UnknownError",
      });
      return res.status(502).json({
        status: "unavailable",
        error: "AI report generation is temporarily unavailable.",
        code: "provider_error",
      });
    }
  });

  router.post("/questionnaire-help", async (req, res) => {
    if (!enabled) {
      return res.status(404).json({
        status: "unavailable",
        error: "AI questionnaire help is not enabled for this server.",
        code: "ai_route_disabled",
      });
    }

    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        status: "unavailable",
        error: "Provide generic field identifiers and explicit consent.",
        code: "invalid_input",
      });
    }

    if (isRateLimited(requestCounts, req, LIMIT)) {
      return res.status(429).json({
        status: "unavailable",
        error: "Too many AI help requests. Please wait a minute and try again.",
        code: "rate_limited",
      });
    }

    try {
      const result = await explainFields(parsed.data.fieldKeys, { consent: parsed.data.consent, db, signal:requestSignal(req,res) });
      if (result.status !== "ready") {
        const code = result.errorCode || "provider_error";
        const message = {
          ai_disabled: "AI questionnaire help is disabled.",
          ai_not_configured: "AI questionnaire help is not configured on the server.",
          quota_exceeded: "The AI service quota is temporarily unavailable.",
          timeout: "The AI service took too long to respond. Please retry.",
          invalid_input: "One or more questionnaire fields are unsupported.",
          invalid_provider_response: "The AI service returned an invalid response.",
        }[code] || "AI questionnaire help is temporarily unavailable.";
        return res.status(statusFor(code)).json({ status: "unavailable", error: message, code });
      }
      return res.json({
        status: "ready",
        guidance: result.guidance,
        disclaimer: "AI-generated general guidance only; not legal advice. No questionnaire answers or document content were sent.",
      });
    } catch (error) {
      log('error',"AI questionnaire route failed unexpectedly", {
        name: error instanceof Error ? error.name : "UnknownError",
      });
      return res.status(502).json({
        status: "unavailable",
        error: "AI questionnaire help is temporarily unavailable.",
        code: "provider_error",
      });
    }
  });

  router.get('/status',async(req,res)=>res.json(await health({signal:requestSignal(req,res)})));

  router.post('/intake-chat',authenticate,async(req,res)=>{
    const parsed=intakeInputSchema.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({status:'unavailable',error:'Provide an owned draft, a bounded conversation and explicit consent.',code:'invalid_input'});
    if(isRateLimited(requestCounts,req,LIMIT))return res.status(429).json({status:'unavailable',error:'Too many AI requests. Please try again later.',code:'rate_limited'});
    try {
      const owned=await db.draft.findFirst({where:{draftId:parsed.data.draftId,userId:req.user.id},select:{draftId:true}});
      if(!owned)return res.status(404).json({status:'unavailable',error:'Draft not found.',code:'draft_not_found'});
      const draft=await loadAgreementDraft(owned.draftId,db);
      const result=await createIntake(parsed.data,{draft,db,context:{userId:req.user.id,draftId:draft.draftId},signal:requestSignal(req,res)});
      if(result.status!=='ready')return res.status(statusFor(result.errorCode)).json({...result,code:result.errorCode,error:'AI intake is unavailable. You can continue filling the questionnaire manually.'});
      const fieldSuggestions=await storeIntakeSuggestions(draft,result,req.user.id,{db,consentVersion:parsed.data.consentVersion});
      const {runId:_runId,...response}=result;
      const alreadySaved=result.fieldSuggestions.length>0&&fieldSuggestions.length===0;
      const savedMessage='Those details are already saved. You can provide another detail or request a change.';
      return res.json({...response,...(alreadySaved?{nextQuestion:savedMessage,reply_text:savedMessage}:{}),fieldSuggestions});
    } catch { return res.status(503).json({status:'unavailable',error:'AI suggestions could not be saved. You can continue manually.',code:'suggestions_unavailable'}); }
  });

  const preReviewRequest=z.object({versionNo:z.number().int().positive(),consent:z.literal(true)}).strict();
  router.post('/drafts/:id/pre-review',authenticate,async(req,res)=>{
    const parsed=preReviewRequest.safeParse(req.body);
    if(!parsed.success||!z.string().uuid().safeParse(req.params.id).success)return res.status(400).json({status:'unavailable',error:'Provide a saved version number and explicit consent.',code:'invalid_input'});
    if(isRateLimited(reportRequestCounts,req,REPORT_LIMIT))return res.status(429).json({status:'unavailable',error:'Too many AI requests.',code:'rate_limited'});
    try{
      const result=await createPreReview({draftId:req.params.id,versionNo:parsed.data.versionNo,userId:req.user.id,consent:true},{db,signal:requestSignal(req,res)});
      if(result.status==='blocked')return res.status(422).json({...result,error:'Saved-version consistency checks need manual review.',code:'pre_review_checks_failed',details:result.checks});
      if(result.status!=='ready')return res.status(statusFor(result.errorCode)).json({...result,code:result.errorCode,error:'AI pre-review is unavailable. Human review remains available.'});
      return res.json(result);
    }catch(e){return res.status(e.status||503).json({status:'unavailable',error:e.status?e.message:'AI pre-review is unavailable.',code:e.code||'provider_error'});}
  });

  const recommendationRequest=z.object({draftId:z.string().uuid(),consent:z.literal(true)}).strict();
  router.post('/recommend-clauses',authenticate,async(req,res)=>{
    const parsed=recommendationRequest.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({status:'unavailable',error:'Provide an owned draft and explicit consent.',code:'invalid_input'});
    if(isRateLimited(requestCounts,req,LIMIT))return res.status(429).json({status:'unavailable',error:'Too many AI requests.',code:'rate_limited'});
    try{
      const owned=await db.draft.findFirst({where:{draftId:parsed.data.draftId,userId:req.user.id},select:{draftId:true}});
      if(!owned)return res.status(404).json({status:'unavailable',error:'Draft not found.',code:'draft_not_found'});
      const draft=await loadAgreementDraft(owned.draftId,db);
      const result=await createRecommendations(draft,{consent:true,db,context:{userId:req.user.id,draftId:draft.draftId},signal:requestSignal(req,res)});
      if(result.status!=='ready')return res.status(statusFor(result.errorCode)).json({...result,code:result.errorCode,error:'AI recommendations are unavailable. Choose clauses manually using the template rules.'});
      return res.json(result);
    }catch{return res.status(503).json({status:'unavailable',error:'AI recommendations are unavailable.',code:'provider_error'});}
  });

  const explanationRequest=z.object({draftId:z.string().uuid(),clauseId:z.coerce.number().int().positive(),consent:z.literal(true)}).strict();
  router.post('/explain-clause',authenticate,async(req,res)=>{
    const parsed=explanationRequest.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({status:'unavailable',error:'Provide an owned draft, assigned clause ID and explicit consent.',code:'invalid_input'});
    if(isRateLimited(requestCounts,req,LIMIT))return res.status(429).json({status:'unavailable',error:'Too many AI requests. Please try again later.',code:'rate_limited'});
    try {
      const owned=await db.draft.findFirst({where:{draftId:parsed.data.draftId,userId:req.user.id},select:{draftId:true}});
      if(!owned)return res.status(404).json({status:'unavailable',error:'Draft not found.',code:'draft_not_found'});
      const draft=await loadAgreementDraft(owned.draftId,db);
      const link=draft.template.clauses.find(c=>c.clauseId===parsed.data.clauseId);
      if(!link)return res.status(404).json({status:'unavailable',error:'Clause not found.',code:'clause_not_found'});
      const {texts,sources}=pinnedClauseMaterial(link);
      const text=texts.find(t=>t.languageCode===draft.languageCode)||texts.find(t=>t.languageCode==='en')||texts[0];
      const result=await explainClause({clauseId:link.clauseId,clauseVersionId:link.clauseVersionId,clauseTitle:text.title,legalText:text.legalText,sources,consent:true},{db,context:{userId:req.user.id,draftId:draft.draftId,retrievedSourceIds:sources.map(s=>s.sectionId)},signal:requestSignal(req,res)});
      if(result.status!=='ready')return res.status(statusFor(result.errorCode)).json({...result,code:result.errorCode,error:'AI explanation is unavailable. Read the reviewed clause and source information instead.'});
      return res.json(result);
    } catch {return res.status(503).json({status:'unavailable',error:'AI explanation is unavailable.',code:'provider_error'});}
  });

  return router;
}
