// Bounded label cardinality; private content, user IDs and arbitrary URLs are never metric labels.
const counts=new Map(),timings=new Map();
const valid=/^[a-zA-Z0-9_:.-]{1,80}$/;
export function count(name){if(!valid.test(name)||!counts.has(name)&&counts.size>=100)return;counts.set(name,(counts.get(name)||0)+1);}
export function duration(name,ms){if(!valid.test(name)||!Number.isFinite(ms)||ms<0||!timings.has(name)&&timings.size>=100)return;const old=timings.get(name)||{count:0,sumMs:0,maxMs:0};timings.set(name,{count:old.count+1,sumMs:old.sumMs+ms,maxMs:Math.max(old.maxMs,ms)});}
export function metricsSnapshot(){return {counters:Object.fromEntries(counts),durations:Object.fromEntries(timings),scope:'per-process; reset on restart'};}
