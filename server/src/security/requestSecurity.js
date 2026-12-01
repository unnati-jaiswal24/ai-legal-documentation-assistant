// Exact configured origins, never Host/X-Forwarded-Host supplied by the requester.
export function allowedOrigins(env=process.env){return new Set([env.CLIENT_URL,...(env.NODE_ENV==='production'?[]:['http://localhost:5173','http://127.0.0.1:5173'])].filter(Boolean));}
export function requestSecurity(env=process.env){return(req,res,next)=>{
 res.setHeader('Cache-Control','private, no-store');
 if(['GET','HEAD','OPTIONS'].includes(req.method))return next();
 const origin=req.get('Origin'),referer=req.get('Referer'),cookie=!!req.cookies?.saraldocs_token;
 // Explicit bearer clients have no ambient cookie authority. With cookies present,
 // an added Authorization header must not bypass the browser origin checks.
 const bearer=!cookie&&env.API_BEARER_AUTH_ENABLED==='true'&&/^Bearer /i.test(req.get('Authorization')||'');
 let source=origin;if(!source&&referer){try{source=new URL(referer).origin;}catch{source='null';}}
 if(source&&!allowedOrigins(env).has(source)||req.get('Sec-Fetch-Site')==='cross-site'&&!bearer)return res.status(403).json({error:'Untrusted request origin.',code:'csrf_rejected'});
 if(!source&&!bearer&&(env.NODE_ENV==='production'||cookie))return res.status(403).json({error:'A trusted browser origin is required.',code:'csrf_rejected'});
 if(!req.is('application/json')&&Number(req.get('Content-Length')||0)>0)return res.status(415).json({error:'Use application/json for API writes.'});
 next();
};}
export function productionReviewGate(env=process.env){return(_req,res,next)=>{if(env.NODE_ENV==='production'&&env.HUMAN_REVIEW_ENABLED!=='true')return res.status(503).json({error:'Human review is not enabled pending approved supervision and privacy policies.',code:'review_policy_pending'});next();};}

export function corsOrigin(env=process.env){const origins=allowedOrigins(env);return(origin,callback)=>{
 if(!origin||origins.has(origin))return callback(null,true);
 if(env.NODE_ENV!=='production'){try{const u=new URL(origin);if(u.protocol==='http:'&&['localhost','127.0.0.1'].includes(u.hostname))return callback(null,true);}catch{}}
 return callback(Object.assign(new Error('Untrusted request origin.'),{status:403,code:'csrf_rejected'}));
};}
