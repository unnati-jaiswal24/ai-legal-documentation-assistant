import{recoveryConfig}from'../mail/config.js';
export function validateProductionConfig(env=process.env){
 if(env.NODE_ENV!=='production')return;
 if(!env.JWT_SECRET||env.JWT_SECRET.length<32||/replace|your_|change|example|default|dev_jwt|production_secret/i.test(env.JWT_SECRET))throw new Error('Production requires a unique JWT_SECRET of at least 32 characters.');
 const origin=new URL(env.CLIENT_URL||'');if(origin.protocol!=='https:'||origin.origin!==env.CLIENT_URL||origin.username||origin.password)throw new Error('CLIENT_URL must be the exact public HTTPS origin.');
 if(env.PASSWORD_RECOVERY_ENABLED==='true')recoveryConfig(env);
 if(!env.DATABASE_URL)throw new Error('DATABASE_URL is required.');
 if(env.AI_PROVIDER&&!['ollama','groq'].includes(env.AI_PROVIDER))throw new Error('Production AI_PROVIDER must be ollama or groq.');
 if(env.AI_ENABLED==='true'&&env.AI_PROVIDER==='groq'&&!env.GROQ_API_KEY?.trim())throw new Error('Groq requires GROQ_API_KEY on the server.');
 if(env.TRUST_PROXY_HOPS!==undefined&&(!/^\d+$/.test(env.TRUST_PROXY_HOPS)||Number(env.TRUST_PROXY_HOPS)>3))throw new Error('Configure 0–3 trusted proxy hops for the actual network.');
}
