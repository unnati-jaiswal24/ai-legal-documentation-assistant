import {z} from 'zod';
import {prisma} from '../lib/db.js';

const live=['PENDING','ACTIVE','PAUSED'];
const active=['pending','accepted'];
const person={userId:true,fullName:true,email:true,deletedAt:true};
const documentSelect={draftId:true,userId:true,status:true,createdAt:true,updatedAt:true,user:{select:person},template:{select:{templateId:true,title:true,versionNo:true,documentType:{select:{typeName:true}}}},_count:{select:{versions:true}},versions:{orderBy:{versionNo:'desc'},take:1,select:{versionNo:true}}};
const reviewSelect={requestId:true,clientId:true,studentId:true,draftId:true,documentTitle:true,status:true,outcome:true,requestedAt:true,requestedCompletionAt:true,roundNo:true,collaborationId:true,client:{select:person},student:{select:{user:{select:person}}},documentVersion:{select:{versionId:true,versionNo:true,generatedAt:true,contentHash:true}},review:{select:{completedAt:true}},_count:{select:{annotations:true,messages:true,feedback:true}}};
const connectionSelect={collaborationId:true,draftId:true,clientId:true,expertId:true,expertName:true,status:true,sequenceNo:true,createdAt:true,updatedAt:true,endedAt:true,endReason:true,pausedByUserId:true,expert:{select:{verificationStatus:true,isAvailable:true,user:{select:{...person,userRoles:{select:{role:{select:{roleName:true}}}}}}}}};
function fail(message,status=400){throw Object.assign(new Error(message),{status});}
function admin(user){if(!user.roles?.includes('ADMIN'))fail('Administrator access is required.',403);}
function uuid(id){if(!z.string().uuid().safeParse(id).success)fail('Choose a valid record.');return id;}
const reference=(prefix,id)=>`${prefix}-${id.slice(0,8).toUpperCase()}`;
function account(user,name){return user?{id:user.userId,name:name||user.fullName,email:user.deletedAt?null:user.email,deleted:!!user.deletedAt}:null;}
function connection(row){if(!row)return null;const expert=account(row.expert.user,row.expertName);return {id:row.collaborationId,documentId:row.draftId,status:row.status,sequenceNo:row.sequenceNo,expert,expertAvailable:!row.expert.user.deletedAt&&row.expert.verificationStatus==='VERIFIED'&&row.expert.user.userRoles.some(link=>link.role.roleName==='EXPERT'),acceptingNewClients:row.expert.isAvailable,createdAt:row.createdAt,updatedAt:row.updatedAt,endedAt:row.endedAt,endReason:row.endReason,pausedBy:row.pausedByUserId===row.clientId?'Client':'Expert'};}
function currentConnection(rows,draftId){const matches=rows.filter(row=>row.draftId===draftId);return matches.find(row=>live.includes(row.status))||matches.find(row=>row.endReason!=='HISTORICAL')||null;}
function flags(review,c,now){
  if(!active.includes(review.status))return [];
  const result=[];
  if(!review.documentVersion?.contentHash)result.push({code:'legacy',label:'No saved version'});
  if(!review.studentId)result.push({code:'unassigned',label:'Unassigned'});
  if(review.requestedCompletionAt&&review.requestedCompletionAt<now)result.push({code:'overdue',label:'Past requested due date'});
  if(c?.status==='PAUSED')result.push({code:'paused',label:'Collaboration paused'});
  if(c&&!c.expertAvailable)result.push({code:'expert_unavailable',label:'Expert unavailable'});
  if(c&&!live.includes(c.status))result.push({code:'ended',label:'Expert connection ended'});
  return result;
}
function nextReview(review,c){
  if(!active.includes(review.status))return {owner:'None',label:'This review round is closed.'};
  if(!review.documentVersion?.contentHash)return {owner:'Client',label:'Submit a new review linked to a saved version.'};
  if(c?.status==='PAUSED')return {owner:c.pausedBy,label:'Resume the collaboration when ready.'};
  if(c&&(!c.expertAvailable||!live.includes(c.status)))return {owner:'Client',label:'Choose a replacement expert.'};
  if(!review.studentId)return {owner:'Available expert',label:'Accept the unassigned review request.'};
  return review.status==='pending'?{owner:'Expert',label:'Accept or decline the review invitation.'}:{owner:'Expert',label:'Finish the review and submit its outcome.'};
}
function nextDocument(draft,c,requests){
  const current=requests.find(row=>active.includes(row.status));
  if(current)return current.nextAction;
  if(['FINALIZED','ARCHIVED'].includes(draft.status))return {owner:'None',label:draft.status==='FINALIZED'?'No further review action is required.':'This document is archived.'};
  if(draft.user.deletedAt)return {owner:'None',label:'The owner account was removed; history is retained.'};
  if(c?.status==='NEEDS_REPLACEMENT')return {owner:'Client',label:'Choose a replacement expert.'};
  if(c?.status==='PAUSED')return {owner:c.pausedBy,label:'Resume the collaboration when ready.'};
  return {
    IN_PROGRESS:{owner:'Client',label:'Finish the details and generate a saved version.'},
    GENERATED:{owner:'Client',label:'Choose a saved version to send for expert review.'},
    REVIEW_PENDING:{owner:'Client',label:'Check the review assignment; no active request is linked.'},
    UNDER_REVIEW:{owner:'Client',label:'Check the review assignment; no active request is linked.'},
    CHANGES_REQUESTED:{owner:'Client',label:'Update the agreement and submit a new saved version.'},
    REVIEWED:{owner:'Client',label:'Finalize the reviewed version when ready.'},
    FINALIZED:{owner:'None',label:'No further review action is required.'},
    ARCHIVED:{owner:'None',label:'This document is archived.'},
  }[draft.status]||{owner:'Client',label:'Check the document workflow.'};
}
async function records(tx,{documentId,requestId}={},now=new Date()){
  const drafts=await tx.draft.findMany({where:requestId&&!documentId?{draftId:{in:[]}}:documentId?{draftId:documentId}:{},select:documentSelect,orderBy:{updatedAt:'desc'}});
  const requests=await tx.reviewRequest.findMany({where:documentId?{draftId:documentId}:requestId?{requestId}:{},select:reviewSelect,orderBy:[{requestedAt:'desc'},{requestId:'desc'}]});
  const collaborations=await tx.documentCollaboration.findMany({where:requestId&&!documentId?{draftId:{in:[]}}:documentId?{draftId:documentId}:{},select:connectionSelect,orderBy:[{updatedAt:'desc'},{sequenceNo:'desc'}]});
  const connections=collaborations.map(connection);
  const reviews=requests.map(row=>{const c=connections.find(item=>item.id===row.collaborationId),expert=c?.expert||account(row.student?.user);return {id:row.requestId,reference:reference('REV',row.requestId),documentId:row.draftId,title:row.documentTitle,client:account(row.client),expert,status:row.status,outcome:row.outcome,roundNo:row.roundNo,versionNo:row.documentVersion?.versionNo??null,version:row.documentVersion,requestedAt:row.requestedAt,dueAt:row.requestedCompletionAt,completedAt:row.review?.completedAt||null,connectionStatus:c?.status||null,connectionId:c?.id||null,counts:row._count,attention:flags(row,c,now),nextAction:nextReview(row,c)};});
  const documents=drafts.map(row=>{const c=currentConnection(collaborations,row.draftId),current=c?connection(c):null,rounds=reviews.filter(review=>review.documentId===row.draftId),latest=rounds[0]||null;
    const attention=rounds.filter(review=>active.includes(review.status)).flatMap(review=>review.attention);
    const ongoing=!['FINALIZED','ARCHIVED'].includes(row.status);
    if(ongoing&&current?.status==='NEEDS_REPLACEMENT')attention.push({code:'replacement',label:'Replacement expert needed'});
    if(ongoing&&current&&live.includes(current.status)&&!current.expertAvailable)attention.push({code:'expert_unavailable',label:'Expert unavailable'});
    if(ongoing&&current?.status==='PAUSED')attention.push({code:'paused',label:'Collaboration paused'});
    if(['REVIEW_PENDING','UNDER_REVIEW'].includes(row.status)&&!rounds.some(review=>active.includes(review.status)))attention.push({code:'missing_review',label:'No active review linked'});
    return {id:row.draftId,reference:reference('DOC',row.draftId),title:row.template.title||row.template.documentType.typeName,documentType:row.template.documentType.typeName,templateId:row.template.templateId,templateVersion:row.template.versionNo,client:account(row.user),status:row.status.toLowerCase(),createdAt:row.createdAt,updatedAt:row.updatedAt,versionCount:row._count.versions,latestVersionNo:row.versions[0]?.versionNo||null,reviewCount:rounds.length,latestReviewId:latest?.id||null,activeReviewId:rounds.find(review=>active.includes(review.status))?.id||null,connection:current,attention:[...new Map(attention.map(flag=>[flag.code,flag])).values()],nextAction:nextDocument(row,current,rounds)};
  });
  return {documents,reviews,connections,updatedAt:now};
}
export async function getAdminOperations(user,{db=prisma,now=new Date()}={}){
  admin(user);return db.$transaction(tx=>records(tx,{},now),{isolationLevel:'RepeatableRead'});
}
async function history(tx,clauses){
  return tx.auditLog.findMany({where:{OR:clauses},select:{auditId:true,action:true,entityType:true,createdAt:true,user:{select:{fullName:true}}},orderBy:[{createdAt:'desc'},{auditId:'desc'}],take:100});
}
export async function getAdminDocumentRecord(id,user,{db=prisma}={}){
  admin(user);uuid(id);
  return db.$transaction(async tx=>{
    const result=await records(tx,{documentId:id});if(!result.documents.length)fail('Document not found.',404);
    const versions=await tx.documentVersion.findMany({where:{draftId:id},select:{versionId:true,versionNo:true,generatedAt:true,contentHash:true},orderBy:{versionNo:'desc'}});
    const clauses=[{entityType:'Draft',entityId:id},{entityType:'DocumentVersion',entityId:{in:versions.map(version=>String(version.versionId))}},{entityType:'ReviewRequest',entityId:{in:result.reviews.map(row=>row.id)}},{entityType:'DocumentCollaboration',entityId:{in:result.connections.map(row=>row.id)}}];
    return {document:result.documents[0],versions,reviews:result.reviews,connections:result.connections,events:await history(tx,clauses)};
  },{isolationLevel:'RepeatableRead'});
}
export async function getAdminReviewRecord(id,user,{db=prisma}={}){
  admin(user);uuid(id);
  return db.$transaction(async tx=>{
    const row=await tx.reviewRequest.findUnique({where:{requestId:id},select:{draftId:true}});if(!row)fail('Review not found.',404);
    const result=await records(tx,{documentId:row.draftId,requestId:id}),review=result.reviews.find(item=>item.id===id);
    const clauses=[{entityType:'ReviewRequest',entityId:id},...(review.version?[{entityType:'DocumentVersion',entityId:String(review.version.versionId)}]:[]),...(review.connectionId?[{entityType:'DocumentCollaboration',entityId:review.connectionId}]:[])];
    return {review,document:result.documents[0]||null,otherReviews:result.reviews.filter(item=>item.id!==id),events:await history(tx,clauses)};
  },{isolationLevel:'RepeatableRead'});
}
