import{AiGatewayError}from'./errors.js';
export class InferenceQueue{
 constructor(){this.active=0;this.waiters=[];}
 acquire(signal,{maxConcurrent=1,queueLimit=8}={}){
  if(signal?.aborted)return Promise.reject(new AiGatewayError('aborted'));
  if(this.active<maxConcurrent){this.active++;return Promise.resolve(this.releaseOnce());}
  if(this.waiters.length>=queueLimit)return Promise.reject(new AiGatewayError('ai_overloaded'));
  return new Promise((resolve,reject)=>{const waiter={resolve,reject,signal};waiter.abort=()=>{this.waiters=this.waiters.filter(w=>w!==waiter);reject(new AiGatewayError('aborted'));};signal?.addEventListener('abort',waiter.abort,{once:true});this.waiters.push(waiter);});
 }
 releaseOnce(){let released=false;return()=>{if(released)return;released=true;this.active--;const w=this.waiters.shift();if(w){w.signal?.removeEventListener('abort',w.abort);this.active++;w.resolve(this.releaseOnce());}};}
}
export const inferenceQueue=new InferenceQueue();
