import {log} from '../observability/logger.js';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/db.js';
import { requireAuth } from '../middlewares/authMiddleware.js';
import { requireRole, requireStudioOrigin } from '../middlewares/roleMiddleware.js';
import { validateTemplate } from '../services/templateValidationService.js';
import * as studio from '../services/studio/studioService.js';
import * as schema from '../services/studio/schemas.js';

const endpoint = (fn) => async (req,res) => {
  try { const result=await fn(req,res); if (!res.headersSent) res.json(result); }
  catch(e) {
    const status=e.status || (['P2002','P2003','P2025'].includes(e.code) ? 409 : 500);
    if(status===500) log('error','Studio request failed',{code:e.code || 'studio_error'});
    res.status(status).json({error:e.status ? e.message : status===409 ? 'A referenced record is missing or a unique value is already in use.' : 'Studio request failed.',code:e.code || 'studio_error',...(e.details ? {details:e.details}: {})});
  }
};
const id = (value) => studio.parse(schema.id,value);
const actor = (req) => req.user.id;
export function createStudioRouter({db=prisma,authenticate=requireAuth}={}) {
 const r=Router(); r.use(authenticate,requireRole('ADMIN'),requireStudioOrigin);
 r.use((_req,res,next)=>{res.setHeader('Cache-Control','private, no-store');next();});
 r.get('/lookups',endpoint(async()=>({policy:studio.legalPolicy(),
  languages:await db.language.findMany(),states:await db.state.findMany({orderBy:{stateName:'asc'}}),
  specializations:await db.specialization.findMany(),
  sources:await db.actSection.findMany({include:{act:true},orderBy:{sectionId:'asc'}}),
 })));
 r.get('/document-types',endpoint(()=>db.documentType.findMany({orderBy:{documentTypeId:'asc'},include:{_count:{select:{templates:true}}}})));
 r.post('/document-types',endpoint(async(req,res)=>{const data=studio.parse(schema.typeCreate,req.body);const type=await db.$transaction(async tx=>{const item=await tx.documentType.create({data});await tx.auditLog.create({data:{userId:actor(req),action:'DOCUMENT_TYPE_CREATED',entityType:'DocumentType',entityId:String(item.documentTypeId)}});return item;});res.status(201);return type;}));
 r.patch('/document-types/:id',endpoint(req=>db.$transaction(async tx=>{const item=await tx.documentType.update({where:{documentTypeId:id(req.params.id)},data:studio.parse(schema.typePatch,req.body)});await tx.auditLog.create({data:{userId:actor(req),action:'DOCUMENT_TYPE_UPDATED',entityType:'DocumentType',entityId:String(item.documentTypeId)}});return item;})));
 r.get('/templates',endpoint(()=>db.template.findMany({orderBy:[{documentTypeId:'asc'},{versionNo:'desc'}],include:{documentType:true,_count:{select:{fields:true,clauses:true}}}})));
 r.post('/templates',endpoint(async(req,res)=>{const data=studio.parse(z.object({documentTypeId:schema.id}).strict(),req.body);res.status(201);return studio.createTemplate(data.documentTypeId,actor(req),db);}));
 r.post('/templates/import',endpoint(async(req,res)=>{res.status(201);return studio.importTemplate(req.body,actor(req),db);}));
 r.get('/templates/:id',endpoint(req=>studio.getTemplate(id(req.params.id),db)));
 r.patch('/templates/:id',endpoint(req=>studio.saveTemplate(id(req.params.id),req.body,actor(req),db)));
 r.get('/templates/:id/changes',endpoint(async(req)=>{const current=await studio.getTemplate(id(req.params.id),db);const previous=await db.template.findFirst({where:{documentTypeId:current.documentTypeId,versionNo:{lt:current.versionNo}},orderBy:{versionNo:'desc'},include:studio.templateInclude});return {previousVersionNo:previous?.versionNo??null,changes:previous?studio.compareTemplateConfigs(previous,current):[]};}));
 r.get('/templates/:id/export',endpoint(async(req)=>studio.exportTemplate(await studio.getTemplate(id(req.params.id),db))));
 r.post('/templates/:id/new-version',endpoint(async(req,res)=>{studio.parse(z.object({}).strict(),req.body || {});res.status(201);return studio.cloneTemplate(id(req.params.id),null,actor(req),db);}));
 r.post('/templates/:id/clone',endpoint(async(req,res)=>{const data=studio.parse(z.object({documentTypeId:schema.id}).strict(),req.body);res.status(201);return studio.cloneTemplate(id(req.params.id),data.documentTypeId,actor(req),db);}));
 r.post('/templates/:id/validate',endpoint(async(req)=>validateTemplate(await studio.getTemplate(id(req.params.id),db))));
 r.post('/templates/:id/preview',endpoint(async(req)=>studio.previewTemplate(await studio.getTemplate(id(req.params.id),db),req.body)));
 r.post('/templates/:id/submit-review',endpoint(req=>studio.submitTemplate(id(req.params.id),actor(req),db)));
 r.post('/templates/:id/publish',endpoint(req=>studio.publishTemplate(id(req.params.id),actor(req),db)));
 r.post('/templates/:id/archive',endpoint(req=>studio.archiveTemplate(id(req.params.id),actor(req),db)));
 r.get('/clauses',endpoint(()=>db.clause.findMany({orderBy:{clauseCode:'asc'},include:{versions:{orderBy:{versionNo:'desc'},include:{texts:true,sources:true}},_count:{select:{templateLinks:true}}}})));
 r.post('/clauses',endpoint(async(req,res)=>{res.status(201);return studio.createClause(req.body,actor(req),db);}));
 r.get('/clauses/:id',endpoint(req=>studio.getClause(id(req.params.id),db)));
 r.post('/clauses/:id/new-version',endpoint(async(req,res)=>{res.status(201);return studio.reviseClause(id(req.params.id),req.body,actor(req),db);}));
 r.post('/clause-versions/:id/submit-review',endpoint(req=>studio.submitClauseVersion(id(req.params.id),actor(req),db)));
 return r;
}
export function createLegalReviewRouter({db=prisma,authenticate=requireAuth}={}) {
 const r=Router(); r.use(authenticate,requireRole('EXPERT'),requireStudioOrigin);
 r.use(async(req,res,next)=>{
  try {
   if(!studio.legalPolicy().enabled) throw new studio.StudioError('Legal-review policy is not configured.',503,'policy_disabled');
   const profile=await db.expert.findUnique({where:{userId:req.user.id}});
   if(profile?.verificationStatus!=='VERIFIED') throw new studio.StudioError('A verified EXPERT account is required.',403);
   res.setHeader('Cache-Control','private, no-store'); next();
  } catch(e) {res.status(e.status || 500).json({error:e.message,code:e.code || 'review_error'});}
 });
 r.get('/queue',endpoint(async()=>({
  templates:await db.template.findMany({where:{status:'DRAFT',reviewStatus:'PENDING'},include:{documentType:true}}),
  clauses:await db.clauseVersion.findMany({where:{status:'DRAFT',reviewStatus:'PENDING'},include:{clause:true,texts:true,sources:true}}),
 })));
 r.get('/templates/:id',endpoint(req=>studio.getTemplate(id(req.params.id),db)));
 r.post('/templates/:id/preview',endpoint(async(req)=>studio.previewTemplate(await studio.getTemplate(id(req.params.id),db),req.body)));
 r.post('/templates/:id/decision',endpoint(req=>studio.reviewTemplate(id(req.params.id),req.body,actor(req),db)));
 r.get('/clauses/:id',endpoint(req=>studio.getClause(id(req.params.id),db)));
 r.post('/clause-versions/:id/decision',endpoint(req=>studio.reviewClauseVersion(id(req.params.id),req.body,actor(req),db)));
 return r;
}
