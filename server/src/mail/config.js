import {z} from 'zod';
export function recoveryConfig(env=process.env){
 if(env.PASSWORD_RECOVERY_ENABLED!=='true')return {enabled:false};
 const key=Buffer.from(env.RESET_DELIVERY_KEY||'','base64');if(key.length!==32||key.toString('base64')!==env.RESET_DELIVERY_KEY)throw new Error('RESET_DELIVERY_KEY must be 32 random bytes encoded as base64.');
 const origin=new URL(env.CLIENT_URL||'');if(!['http:','https:'].includes(origin.protocol)||origin.origin!==env.CLIENT_URL||origin.username||origin.password||env.NODE_ENV==='production'&&origin.protocol!=='https:')throw new Error('Configure the canonical recovery origin.');
 const port=Number(env.SMTP_PORT||465);if(!env.SMTP_HOST||!env.SMTP_USER||!env.SMTP_PASSWORD||!Number.isInteger(port)||port<1||port>65535||!z.email().safeParse(env.SMTP_FROM).success)throw new Error('Configure SMTP host, port, credentials and a verified sender address.');
 return {enabled:true,key,origin:origin.origin,from:env.SMTP_FROM,transport:{host:env.SMTP_HOST,port,secure:port===465,requireTLS:true,auth:{user:env.SMTP_USER,pass:env.SMTP_PASSWORD},tls:{rejectUnauthorized:true,minVersion:'TLSv1.2'},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,logger:false,debug:false}};
}
