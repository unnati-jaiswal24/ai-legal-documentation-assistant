import {randomBytes,randomUUID,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import bcrypt from 'bcryptjs';import{z}from'zod';
import{prisma}from'../lib/db.js';import{serializable}from'./draftStateService.js';import{recoveryConfig}from'../mail/config.js';import{count}from'../observability/metrics.js';
const hash=token=>createHash('sha256').update(token).digest('hex');
export function sealResetToken(token,key){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from('saraldocs-password-reset:v1'));
 const ciphertext=Buffer.concat([cipher.update(token,'utf8'),cipher.final()]);
 return [iv,cipher.getAuthTag(),ciphertext].map(x=>x.toString('base64')).join('.');
}
export function openResetToken(payload,key){const[iv,tag,text]=payload.split('.').map(s=>Buffer.from(s,'base64'));const decipher=createDecipheriv('aes-256-gcm',key,iv);decipher.setAAD(Buffer.from('saraldocs-password-reset:v1'));decipher.setAuthTag(tag);return Buffer.concat([decipher.update(text),decipher.final()]).toString('utf8');}
const invalid=()=>Object.assign(new Error('This password reset link is invalid, expired or already used.'),{status:400,code:'invalid_reset_token'});
function configOrFail(env){let c;try{c=recoveryConfig(env);}catch{throw Object.assign(new Error('Password recovery is unavailable.'),{status:503,code:'reset_delivery_unconfigured'});}if(!c.enabled)throw Object.assign(new Error('Password recovery is not enabled. Contact the administrator.'),{status:503,code:'reset_delivery_unconfigured'});return c;}
export async function requestPasswordReset(email,{db=prisma,env=process.env,now=new Date()}={}){
 const config=configOrFail(env),parsed=z.email().max(254).safeParse(email);if(!parsed.success)throw Object.assign(new Error('Provide a valid email address.'),{status:400,code:'invalid_input'});
 await serializable(db,async tx=>{const user=await tx.user.findUnique({where:{email:parsed.data}});if(!user||user.deletedAt)return;
  const recent=await tx.passwordResetToken.findFirst({where:{userId:user.userId,createdAt:{gte:new Date(now.getTime()-60000)}}});if(recent)return;
  const token=randomBytes(32).toString('hex');await tx.passwordResetToken.updateMany({where:{userId:user.userId,usedAt:null},data:{expiresAt:now,deliveryStatus:'EXPIRED',encryptedPayload:null}});
  await tx.passwordResetToken.create({data:{userId:user.userId,tokenHash:hash(token),sessionVersion:user.sessionVersion,expiresAt:new Date(now.getTime()+15*60000),encryptedPayload:sealResetToken(token,config.key),createdAt:now,nextAttemptAt:now}});
  await tx.auditLog.create({data:{userId:user.userId,action:'PASSWORD_RESET_REQUESTED',entityType:'User',entityId:user.userId}});
 });return {ok:true,message:'If an account with that email exists, password reset instructions have been requested.'};
}
export async function consumePasswordReset(token,newPassword,{db=prisma,env=process.env,now=new Date()}={}){
 configOrFail(env);if(!/^[a-f0-9]{64}$/.test(token||'')||typeof newPassword!=='string'||newPassword.length<12||Buffer.byteLength(newPassword,'utf8')>72)throw invalid();
 const candidate=await db.passwordResetToken.findUnique({where:{tokenHash:hash(token)},include:{user:{select:{sessionVersion:true}}}});
 if(!candidate||candidate.usedAt||candidate.expiresAt<=now||candidate.sessionVersion!==candidate.user.sessionVersion)throw invalid();
 const passwordHash=await bcrypt.hash(newPassword,12);
 return serializable(db,async tx=>{const row=await tx.passwordResetToken.findUnique({where:{tokenHash:hash(token)},include:{user:true}});
  if(!row||row.usedAt||row.expiresAt<=now||row.sessionVersion!==row.user.sessionVersion)throw invalid();
  const updated=await tx.passwordResetToken.updateMany({where:{resetId:row.resetId,usedAt:null,expiresAt:{gt:now}},data:{usedAt:now,encryptedPayload:null}});if(updated.count!==1)throw invalid();
  await tx.user.update({where:{userId:row.userId},data:{passwordHash,sessionVersion:{increment:1}}});
  await tx.passwordResetToken.updateMany({where:{userId:row.userId,usedAt:null},data:{expiresAt:now,deliveryStatus:'EXPIRED',encryptedPayload:null}});
  await tx.auditLog.create({data:{userId:row.userId,action:'PASSWORD_RESET_COMPLETED',entityType:'User',entityId:row.userId}});return {ok:true,message:'Password updated. Please sign in again.'};
 });
}
export async function deliverResetBatch({db=prisma,env=process.env,sendMail,now=new Date(),batchSize=10}={}){
 const c=configOrFail(env);if(!sendMail)throw new Error('A configured mail transport is required.');
 await db.passwordResetToken.updateMany({where:{encryptedPayload:{not:null},OR:[{expiresAt:{lte:now}},{usedAt:{not:null}}]},data:{encryptedPayload:null,deliveryStatus:'EXPIRED'}});
 const rows=await db.passwordResetToken.findMany({where:{expiresAt:{gt:now},usedAt:null,attempts:{lt:3},encryptedPayload:{not:null},OR:[{deliveryStatus:'PENDING',nextAttemptAt:{lte:now}},{deliveryStatus:'SENDING',lockedAt:{lt:new Date(now.getTime()-60000)}}]},orderBy:{createdAt:'asc'},take:Math.min(10,Math.max(1,batchSize))});let sent=0,failed=0;
 for(const row of rows){const leaseId=randomUUID();const claim=await db.passwordResetToken.updateMany({where:{resetId:row.resetId,deliveryStatus:row.deliveryStatus,attempts:row.attempts,leaseId:row.leaseId,usedAt:null,expiresAt:{gt:now}},data:{deliveryStatus:'SENDING',leaseId,lockedAt:new Date(),attempts:{increment:1}}});if(claim.count!==1)continue;
  try{const current=await db.passwordResetToken.findUnique({where:{resetId:row.resetId},include:{user:true}});if(current.user.sessionVersion!==current.sessionVersion||current.usedAt||current.expiresAt<=new Date()){await db.passwordResetToken.updateMany({where:{resetId:row.resetId,leaseId},data:{deliveryStatus:'EXPIRED',encryptedPayload:null}});continue;}
   const token=openResetToken(current.encryptedPayload,c.key);if(hash(token)!==current.tokenHash)throw new Error('Invalid encrypted payload.');
   const link=new URL('/auth',c.origin);link.hash=new URLSearchParams({resetToken:token}).toString();
   await sendMail({from:c.from,to:current.user.email,subject:'Reset your SaralDocs password',messageId:`<reset-${row.resetId}@${new URL(c.origin).hostname}>`,text:`A password reset was requested for your SaralDocs account. Open this link to choose a new password:\n\n${link.href}\n\nThis link expires 15 minutes after the request and can be used once. If you did not request it, ignore this email.`});
   await db.passwordResetToken.updateMany({where:{resetId:row.resetId,leaseId,deliveryStatus:'SENDING'},data:{deliveryStatus:'SENT',encryptedPayload:null,leaseId:null,lockedAt:null}});count('mail.reset_sent');sent++;
  }catch{await db.passwordResetToken.updateMany({where:{resetId:row.resetId,leaseId,deliveryStatus:'SENDING'},data:{deliveryStatus:row.attempts>=2?'FAILED':'PENDING',nextAttemptAt:new Date(Date.now()+60000),...(row.attempts>=2?{encryptedPayload:null}:{}),leaseId:null,lockedAt:null}});count('mail.reset_failure');failed++;}
 }return {sent,failed};
}
