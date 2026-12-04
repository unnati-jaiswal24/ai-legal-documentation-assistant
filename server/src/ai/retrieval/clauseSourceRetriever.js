import { legalSourceSnapshotSchema } from '../../services/legalSourceSnapshot.js';
/** Frozen direct relationships are authoritative even when the derived index is unavailable. */
export function retrieveClauseSources({clauseId,clauseVersionId,clauseTitle,legalText,sources=[]}) {
 if(!Number.isSafeInteger(clauseVersionId)||clauseVersionId<1)throw new Error('A pinned version is required.');
 const result=[{sourceId:`CV${clauseVersionId}`,sourceType:'APPROVED_CLAUSE_VERSION',content:legalText,citation:{clauseId,clauseVersionId,title:clauseTitle}}];
 for(const raw of sources){const s=legalSourceSnapshotSchema.parse(raw);if(!s.excerpt.trim())continue;result.push({sourceId:`CV${clauseVersionId}:S${s.sectionId}`,sourceType:'ACT_SECTION',content:s.excerpt,citation:s});}
 if(new Set(result.map(s=>s.sourceId)).size!==result.length)throw new Error('Duplicate direct sources.');
 return result;
}
