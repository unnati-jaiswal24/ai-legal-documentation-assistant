import {z} from 'zod';
export const serializeNotification = row => ({id:row.notificationId,userId:row.userId,title:row.title,message:row.message,type:row.type,href:row.href,read:row.read,createdAt:row.createdAt.toISOString()});
// Called in the same transaction as the underlying event. Never notify the actor.
export async function notify(tx,{recipients,actorId,type,title,message,href,eventKey}) {
  const ids=[...new Set(recipients)].filter(id=>id&&id!==actorId);
  if(!ids.length)return;
  const users=await tx.user.findMany({where:{userId:{in:ids},deletedAt:null},select:{userId:true}});
  await tx.notification.createMany({data:users.map(user=>({userId:user.userId,type,title,message,href,eventKey})),skipDuplicates:true});
}
export async function notifyReview(tx,request,{actorId,type,title,message,eventKey,experts=false,anchor=null}) {
  let recipients;
  if(experts) {
    recipients=request.studentId ? [(await tx.studentProfile.findUnique({where:{studentId:request.studentId},select:{userId:true}}))?.userId] : (await tx.expert.findMany({where:{verificationStatus:'VERIFIED',isAvailable:true,user:{deletedAt:null,studentProfile:{isNot:null},userRoles:{some:{role:{roleName:'EXPERT'}}}}},select:{userId:true}})).map(expert=>expert.userId);
  } else recipients=[request.clientId];
  return notify(tx,{recipients,actorId,type,title,message,href:experts&&!request.studentId?'/reviews':`/reviews/${request.requestId}${anchor?`#${anchor}`:''}`,eventKey});
}
export async function listNotifications(db,userId,query) {
  const parsed=z.object({limit:z.coerce.number().int().min(1).max(50).default(30),cursor:z.string().uuid().optional()}).safeParse(query);
  if(!parsed.success)throw Object.assign(new Error('Invalid notification page.'),{status:400});
  const {limit,cursor}=parsed.data;
  if(cursor&&!await db.notification.findFirst({where:{notificationId:cursor,userId},select:{notificationId:true}}))throw Object.assign(new Error('Notification page not found.'),{status:404});
  const [rows,unreadCount]=await Promise.all([db.notification.findMany({where:{userId},orderBy:[{createdAt:'desc'},{notificationId:'desc'}],take:limit+1,...(cursor?{cursor:{notificationId:cursor},skip:1}:{})}),db.notification.count({where:{userId,read:false}})]);
  return {items:rows.slice(0,limit).map(serializeNotification),unreadCount,nextCursor:rows.length>limit?rows[limit-1].notificationId:null};
}
