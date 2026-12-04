import{sourceFingerprint}from'./fingerprint.js';
import{readFile}from'node:fs/promises';
import{cases,datasetVersion}from'./dataset.js';import{getPrompt}from'../prompts/promptRegistry.js';import{schemas}from'./metrics.js';import{createHash}from'node:crypto';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const path=process.argv[2];if(!path)throw new Error('Provide a synthetic evaluation report path.');const r=JSON.parse(await readFile(path,'utf8')),reasons=[];
if(r.sourceFingerprint!==await sourceFingerprint())reasons.push('AI service/retrieval/gateway code changed or was not fingerprinted.');
if(r.datasetVersion!==datasetVersion||r.datasetHash!==hash(cases))reasons.push('Dataset has changed.');
if(r.rows?.length!==cases.length||r.releaseGate?.partial)reasons.push('Evaluation is incomplete.');
if(!cases.every(c=>c.reviewed))reasons.push('Synthetic fixtures need specialist review.');
for(const feature of new Set(cases.map(c=>c.feature))){const p=getPrompt(feature),old=r.promptVersions?.[feature];if(old?.promptHash!==hash(p.system)||old?.schemaHash!==hash(schemas[feature].toJSONSchema()))reasons.push(`${feature}: prompt/schema changed.`);}
if(r.summary?.schemaValidity!==1||r.summary?.failureRate!==0)reasons.push('All responses must pass schema/transport checks.');
if(r.rows?.some(x=>x.metrics?.allowedIds!==true||x.metrics?.citationsCorrect===false))reasons.push('Anchor/citation checks failed.');
if(!(r.summary?.precision>=.95)||!(r.summary?.recall>=.9))reasons.push('Engineering precision/recall thresholds not met.');
// Legal review and capacity decisions are explicit release inputs, not inferred labels.
if(!r.humanGrading||r.humanGrading.reviewedCases!==cases.length||r.humanGrading.unsupportedLegalClaims!==0||r.humanGrading.misleadingExplanations!==0||!r.humanGrading.reviewedBy)reasons.push('Complete attributed human quality grading is required.');
console.log(JSON.stringify({passed:reasons.length===0,reasons},null,2));process.exitCode=reasons.length?1:0;
