import jwt from 'jsonwebtoken';
import{prisma}from'../lib/db.js';
export const AUTH_COOKIE_NAME='saraldocs_token';
export function jwtSecret(env=process.env){if(env.JWT_SECRET)return env.JWT_SECRET;if(env.NODE_ENV==='production')throw new Error('JWT_SECRET is required.');return 'saraldocs_dev_jwt_secret_change_in_prod_2026';}
export function createAuthMiddleware({db=prisma}={}){return async(req,res,next)=>{
 try{
  let token=req.cookies?.[AUTH_COOKIE_NAME];const cookie=!!token;
  if(!token&&process.env.API_BEARER_AUTH_ENABLED==='true'&&req.get('Authorization')?.startsWith('Bearer '))token=req.get('Authorization').slice(7);
  // Keep development API compatibility; production bearer use is explicit opt-in.
  if(!token&&process.env.NODE_ENV!=='production'&&req.get('Authorization')?.startsWith('Bearer '))token=req.get('Authorization').slice(7);
  if(!token)return res.status(401).json({error:'Authentication required. Please sign in.'});
  const decoded=jwt.verify(token,jwtSecret(),{algorithms:['HS256']});
  if(decoded.purpose)return res.status(401).json({error:'Invalid session token.'});
  const user=await db.user.findUnique({where:{userId:decoded.userId},include:{userRoles:{include:{role:true}}}});
  if(!user||user.deletedAt||(decoded.sv??0)!==(user.sessionVersion??0)||process.env.NODE_ENV==='production'&&!Number.isInteger(decoded.sv))return res.status(401).json({error:'This session is no longer valid. Please sign in.'});
  req.user={id:user.userId,fullName:user.fullName,email:user.email,languageCode:user.languageCode,roles:user.userRoles.map(r=>r.role.roleName)};req.authMode=cookie?'cookie':'bearer';next();
 }catch(err){return res.status(401).json({error:err.name==='TokenExpiredError'?'Session expired. Please sign in again.':'Invalid token. Please sign in again.'});}
};}
export const requireAuth=createAuthMiddleware();
export function signToken(user){return jwt.sign({userId:user.userId,sv:user.sessionVersion??0},jwtSecret(),{algorithm:'HS256',expiresIn:process.env.ACCESS_TOKEN_TTL||(process.env.NODE_ENV==='production'?'8h':'7d')});}
export function setAuthCookie(res,token){res.cookie(AUTH_COOKIE_NAME,token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/',maxAge:process.env.NODE_ENV==='production'?8*60*60*1000:7*24*60*60*1000});}
export function clearAuthCookie(res){res.clearCookie(AUTH_COOKIE_NAME,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'strict',path:'/'});}
export function tokenResponse(req,token){return process.env.API_BEARER_AUTH_ENABLED==='true'&&req.get('X-Auth-Mode')==='bearer'?{token}:{};}
