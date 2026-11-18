import test from 'node:test';
import assert from 'node:assert/strict';
import { embed } from './embeddingService.js';
import { validateCitations } from './legalRetriever.js';
import { retrievalTables } from './tables.js';
test('embedding transport uses configured model, rejects malformed vectors, and never truncates sources',async()=>{
 const old=process.env.OLLAMA_EMBEDDING_MODEL;process.env.OLLAMA_EMBEDDING_MODEL='fixture';
 try{let sent;const result=await embed('synthetic',{fetchImpl:async(url,o)=>{sent={url,body:JSON.parse(o.body)};return new Response(JSON.stringify({embeddings:[[1,0,0]]}));}});assert.equal(result.model,'fixture');assert.equal(sent.body.truncate,false);assert.match(sent.url,/api\/embed$/);
 for(const vector of [[],[0,0],[null,1],['1',0]])await assert.rejects(embed('synthetic',{fetchImpl:async()=>new Response(JSON.stringify({embeddings:[vector]}))}),{code:'invalid_provider_response'});
 }finally{if(old===undefined)delete process.env.OLLAMA_EMBEDDING_MODEL;else process.env.OLLAMA_EMBEDDING_MODEL=old;}
});
test('citation allowlists reject unknown and duplicated IDs; schema identifiers cannot become SQL',()=>{
 const sources=[{sourceId:'K1'}];assert.ok(validateCitations(['K1'],sources));assert.equal(validateCitations(['K1','K1'],sources),false);assert.equal(validateCitations(['K2'],sources),false);assert.throws(()=>retrievalTables('public;DROP TABLE users'),/Invalid/);
});
