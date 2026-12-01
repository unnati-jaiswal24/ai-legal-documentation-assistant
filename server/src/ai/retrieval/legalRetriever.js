import {count,duration} from '../../observability/metrics.js';
import { retrievalTables } from './tables.js';
import { z } from 'zod';
import { prisma } from '../../lib/db.js';
import { embed } from './embeddingService.js';
const input=z.object({query:z.string().trim().min(1).max(2000),jurisdiction:z.string().min(1).max(10),language:z.string().min(1).max(20),clauseIds:z.array(z.number().int().positive()).max(100).default([]),documentType:z.number().int().positive(),templateId:z.number().int().positive().optional(),limit:z.number().int().min(1).max(20).default(8)}).strict();
async function retrieveInternal(options,{db=prisma,embedding=embed,schema}={}) {
 if(process.env.NODE_ENV==='production'&&process.env.AI_RAG_ENABLED!=='true'||process.env.AI_RAG_ENABLED==='false')return [];
 const tables=retrievalTables(schema);
 const p=input.parse(options),model=process.env.OLLAMA_EMBEDDING_MODEL||null;
 // Scope before ranking; current approval is checked even for an old index.
 const candidates=await db.$queryRaw`SELECT k.chunk_id AS id,k.content,k.citation_json AS citation,k.clause_id AS "clauseId",k.source_type AS "sourceType",k.embedding_model AS "embeddingModel",
 CASE WHEN k.clause_id=ANY(${p.clauseIds}::int[]) THEN CASE WHEN k.source_type='ACT_SECTION' THEN 0 ELSE 1 END ELSE 2 END AS tier,
 ts_rank_cd(to_tsvector('simple',k.content),plainto_tsquery('simple',${p.query})) AS rank
 FROM ${tables.legal_knowledge_chunks} k JOIN ${tables.templates} t ON t.template_id=k.template_id JOIN ${tables.document_types} d ON d.document_type_id=t.document_type_id JOIN ${tables.clause_versions} v ON v.clause_version_id=k.clause_version_id
 WHERE k.approved AND t.status='APPROVED' AND d.active AND v.status='APPROVED' AND t.document_type_id=${p.documentType} AND (${p.templateId||null}::int IS NULL OR t.template_id=${p.templateId||null})
 AND k.jurisdiction_code=${p.jurisdiction} AND k.language_code=${p.language}
 ORDER BY tier,rank DESC,k.chunk_id LIMIT 200`;
 const selected=candidates.filter(c=>c.tier<2||Number(c.rank)>0).slice(0,p.limit);
 if(selected.length<p.limit&&model){try{const e=await embedding(p.query);if(e.model!==model)throw new Error('Model mismatch');
 const nearest=await db.$queryRaw`SELECT k.chunk_id AS id FROM ${tables.legal_knowledge_chunks} k WHERE k.chunk_id=ANY(${candidates.filter(c=>c.embeddingModel===model).map(c=>c.id)}::int[]) AND vector_dims(k.embedding)=${e.vector.length} ORDER BY k.embedding <=> ${JSON.stringify(e.vector)}::public.vector,k.chunk_id LIMIT ${p.limit}`;
 for(const n of nearest){if(!selected.some(s=>s.id===n.id)&&selected.length<p.limit)selected.push(candidates.find(c=>c.id===n.id));}
 }catch{/* Relational/lexical retrieval remains available when embeddings are unavailable. */}}
 return selected.map(c=>({sourceId:`K${c.id}`,content:c.content,citation:c.citation,sourceType:c.sourceType,clauseId:c.clauseId}));
}
export function sourceContext(sources){return sources.map(s=>`[SOURCE ${s.sourceId}]\n${JSON.stringify(s.citation)}\n${s.content}`).join('\n\n');}
export function validateCitations(sourceIds,sources){return Array.isArray(sourceIds)&&sourceIds.length>0&&new Set(sourceIds).size===sourceIds.length&&sourceIds.every(id=>sources.some(s=>s.sourceId===id));}

export async function retrieve(options,deps){const start=Date.now();try{const rows=await retrieveInternal(options,deps);count('retrieval.requests');if(!rows.length)count('retrieval.empty');return rows;}catch(e){count('retrieval.failures');throw e;}finally{duration('retrieval.duration',Date.now()-start);}}
