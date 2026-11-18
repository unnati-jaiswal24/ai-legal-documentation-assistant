import {setTimeout as delay} from 'node:timers/promises';
// Workflow state describes the latest saved version, never legal approval or signing.
const transitions = {
 IN_PROGRESS:['GENERATED'], GENERATED:['GENERATED','IN_PROGRESS','REVIEW_PENDING'],
 REVIEW_PENDING:['UNDER_REVIEW','GENERATED'], UNDER_REVIEW:['CHANGES_REQUESTED','REVIEWED','GENERATED'],
 CHANGES_REQUESTED:['IN_PROGRESS','GENERATED','REVIEW_PENDING'], REVIEWED:['IN_PROGRESS','GENERATED','REVIEW_PENDING','FINALIZED'], FINALIZED:[],
};
export function assertDraftTransition(from,to) {
 if(!transitions[from]?.includes(to))throw Object.assign(new Error(`Cannot move draft from ${from} to ${to}.`),{status:409,code:'invalid_draft_transition'});
}
export async function transitionDraft(tx,draft,to,{generation=false}={}){if(generation&&draft.status==='REVIEW_PENDING')throw Object.assign(new Error('Finish the active review before generating a new version.'),{status:409,code:'invalid_draft_transition'});assertDraftTransition(draft.status,to);return tx.draft.update({where:{draftId:draft.draftId},data:{status:to}});}
export function editableStatus(status){if(['REVIEW_PENDING','UNDER_REVIEW','FINALIZED'].includes(status))throw Object.assign(new Error('Finish the active review or create a new draft before editing this document.'),{status:409,code:'draft_locked'});return status==='IN_PROGRESS'?status:'IN_PROGRESS';}
export const retryPause=attempt=>delay(15*2**attempt+Math.floor(Math.random()*15));
export function isSerializationConflict(e){return e.code==='P2034'||['40001','40P01'].includes(e.code)||e.name==='DriverAdapterError'&&['40001','40P01'].includes(e.cause?.originalCode);}
export function transactionConflict(){return Object.assign(new Error('Concurrent writes conflicted. Reload and retry.'),{code:'P2034',status:409});}
export async function serializable(db,work){for(let i=0;i<5;i++)try{return await db.$transaction(work,{isolationLevel:'Serializable'});}catch(e){if(!isSerializationConflict(e))throw e;if(i===4)throw transactionConflict();await retryPause(i);}}
