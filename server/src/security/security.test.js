import test from'node:test';import assert from'node:assert/strict';import express from'express';import cookieParser from'cookie-parser';import request from'supertest';
import{requestSecurity,productionReviewGate,corsOrigin}from'./requestSecurity.js';import{validateProductionConfig}from'./productionConfig.js';import{createAuthMiddleware,signToken,setAuthCookie,tokenResponse}from'../middlewares/authMiddleware.js';
const env={NODE_ENV:'production',CLIENT_URL:'https://legal.example',JWT_SECRET:'a-unique-long-random-test-key-123456789',DATABASE_URL:'postgresql://test',API_BEARER_AUTH_ENABLED:'true'};
test('production config rejects insecure secrets/origins and uncontrolled proxy trust',()=>{assert.doesNotThrow(()=>validateProductionConfig(env));for(const patch of [{JWT_SECRET:'short'},{CLIENT_URL:'http://legal.example'},{CLIENT_URL:'https://legal.example/path'},{TRUST_PROXY_HOPS:'true'},{AI_PROVIDER:'gemini'}])assert.throws(()=>validateProductionConfig({...env,...patch}));});
test('global CSRF checks exact origin, missing sources, cross-site requests and cookie/bearer precedence',async()=>{
 const app=express();app.use(cookieParser(),requestSecurity(env));app.post('/write',(_req,res)=>res.json({ok:true}));
 const send=()=>request(app).post('/write').send({});
 for(const origin of ['https://evil.example','null','https://legal.example.evil.invalid'])assert.equal((await send().set('Origin',origin)).status,403);
 assert.equal((await send()).status,403);assert.equal((await send().set('Origin',env.CLIENT_URL)).status,200);assert.equal((await send().set('Referer',`${env.CLIENT_URL}/drafts`)).status,200);
 assert.equal((await send().set('Authorization','Bearer explicit-api-token')).status,200);
 assert.equal((await send().set('Cookie','saraldocs_token=ambient').set('Authorization','Bearer attacker')).status,403);
 assert.equal((await send().set('Origin',env.CLIENT_URL).set('Sec-Fetch-Site','cross-site')).status,403);
});
test('session version revokes issued cookies; browser responses do not expose bearer tokens',async()=>{
 const user={userId:'00000000-0000-0000-0000-000000000003',sessionVersion:0,userRoles:[]};const db={user:{findUnique:async()=>user}};
 const app=express();app.use(cookieParser());app.get('/me',createAuthMiddleware({db}),(_req,res)=>res.json({ok:true}));app.get('/cookie',(_req,res)=>{setAuthCookie(res,'synthetic-token');res.end();});
 const token=signToken(user);assert.equal((await request(app).get('/me').set('Cookie',`saraldocs_token=${token}`)).status,200);user.sessionVersion++;assert.equal((await request(app).get('/me').set('Cookie',`saraldocs_token=${token}`)).status,401);
 assert.deepEqual(tokenResponse({get:()=>undefined},'secret'),{});const cookie=(await request(app).get('/cookie')).headers['set-cookie'][0];assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);
});
test('real-user human review remains production-disabled pending explicit policy enablement',async()=>{const app=express();app.use(productionReviewGate(env));app.post('/',(_req,res)=>res.end());assert.equal((await request(app).post('/')).status,503);});

test('CORS rejects untrusted production origins as 403 without reflecting untrusted input',()=>{let error,allowed;corsOrigin(env)('https://evil.invalid',(e,v)=>{error=e;allowed=v;});assert.equal(error.status,403);assert.equal(error.code,'csrf_rejected');assert.doesNotMatch(error.message,/evil/);assert.equal(allowed,undefined);corsOrigin(env)(env.CLIENT_URL,(e,v)=>{assert.equal(e,null);assert.equal(v,true);});});
