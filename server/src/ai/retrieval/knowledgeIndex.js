import { retrievalTables } from './tables.js';
import { prisma } from '../../lib/db.js';
import { hashSnapshot } from '../../services/agreementSnapshot.js';
import { embed } from './embeddingService.js';
export async function retrievalReadiness(db=prisma) {
 const rows=await db.$queryRaw`SELECT extversion FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='vector' AND n.nspname='public'`;
 return {ready:rows.length===1,extension:rows[0]?.extversion||null,embeddingModel:process.env.OLLAMA_EMBEDDING_MODEL||null};
}
export function chunksForTemplate(t) {
 const chunks=[];
 for(const link of t.clauses){const v=link.clauseVersion;if(!v||v.status!=='APPROVED')continue;
 for(const text of v.texts){for(const state of t.states){
 const base={templateId:t.templateId,clauseId:link.clauseId,clauseVersionId:v.clauseVersionId,jurisdictionCode:state.stateCode,languageCode:text.languageCode};
 const append=(sourceType,sourceId,content,citationJson)=>{if(!content.trim())return;const row={...base,sourceType,sourceId,content:content.trim().replace(/\r\n/g,'\n'),citationJson};row.stableKey=[t.templateId,v.clauseVersionId,state.stateCode,text.languageCode,sourceType,sourceId].join(':');row.contentHash=hashSnapshot({content:row.content,citationJson});chunks.push(row);};
 append('APPROVED_CLAUSE_VERSION',String(v.clauseVersionId),`${text.title}\n${text.legalText}`,{clauseId:link.clauseId,clauseVersionId:v.clauseVersionId,versionNo:v.versionNo,title:text.title});
 for(const source of v.sources){const s=source.sourceSnapshot;append('ACT_SECTION',`${v.clauseVersionId}:${source.sectionId}`,s.excerpt,{...s,clauseVersionId:v.clauseVersionId});}
 }}}
 return chunks;
}
export async function indexKnowledge({db=prisma,rebuild=false,embedding=embed,schema}={}) {
 const tables=retrievalTables(schema);
 if(!(await retrievalReadiness(db)).ready)throw new Error('pgvector must be installed in public before indexing.');
 const templates=await db.template.findMany({where:{status:'APPROVED',documentType:{active:true}},include:{states:true,clauses:{include:{clauseVersion:{include:{texts:true,sources:true}}}}}});
 const chunks=templates.flatMap(chunksForTemplate),model=process.env.OLLAMA_EMBEDDING_MODEL||null,counts={created:0,updated:0,unchanged:0,removed:0,embedded:0};
 const previous=await db.legalKnowledgeChunk.findMany();
 if(!rebuild&&previous.some(c=>c.embeddingModel&&c.embeddingModel!==model))throw new Error('Embedding model changed. Run with --rebuild to replace the index.');
 // Prepare changed embeddings before any write; a provider failure leaves the index intact.
 const prepared=[];
 for(const c of chunks){const old=previous.find(p=>p.stableKey===c.stableKey);if(!rebuild&&old?.contentHash===c.contentHash&&old.embeddingModel===model){counts.unchanged++;continue;}
 const vector=model?await embedding(c.content):null;if(vector&&vector.model!==model)throw new Error('Embedding model mismatch.');prepared.push({c,vector,old});}
 await db.$transaction(async tx=>{
 for(const {c,vector,old} of prepared){const row=await tx.legalKnowledgeChunk.upsert({where:{stableKey:c.stableKey},create:c,update:{...c,updatedAt:new Date(),approved:true}});
 if(vector){await tx.$executeRaw`UPDATE ${tables.legal_knowledge_chunks} SET embedding=${JSON.stringify(vector.vector)}::public.vector,embedding_model=${model} WHERE chunk_id=${row.chunkId}`;counts.embedded++;}
 else await tx.$executeRaw`UPDATE ${tables.legal_knowledge_chunks} SET embedding=NULL,embedding_model=NULL WHERE chunk_id=${row.chunkId}`;
 counts[old?'updated':'created']++;}
 const deleted=await tx.legalKnowledgeChunk.deleteMany({where:{stableKey:{notIn:chunks.map(c=>c.stableKey)}}});counts.removed=deleted.count;
 },{isolationLevel:'Serializable',timeout:60000});return counts;
}
