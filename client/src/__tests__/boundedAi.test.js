import { before,after,describe,it } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';

describe('Bounded AI client',()=>{
 let vite,client,config,oldFetch;
 before(async()=>{vite=await createServer({define:{'import.meta.env.PROD':'true','import.meta.env.VITE_AI_MOCK_MODE':'"true"'},server:{middlewareMode:true,hmr:false,ws:false}});client=await vite.ssrLoadModule('./src/api/ai/client.js');config=await vite.ssrLoadModule('./src/api/ai/config.js');oldFetch=globalThis.fetch;});
 after(async()=>{globalThis.fetch=oldFetch;await vite.close();});
 it('production disables mocks even when the development flag is true and propagates HTTP/network failures',async()=>{
  assert.equal(config.isMockMode(),false);
  for(const status of [401,403,404,429,502,503]){
   globalThis.fetch=async()=>({ok:false,status,json:async()=>({error:'Unavailable'})});
   await assert.rejects(client.sendIntakeChat({draftId:'owned',message:'Synthetic project fee',consent:true}));
   await assert.rejects(client.explainClause({draftId:'owned',clauseId:1,consent:true}));
  }
  globalThis.fetch=async()=>{throw new TypeError('Offline');};await assert.rejects(client.sendIntakeChat({message:'Synthetic scope',consent:true}),e=>e.code==='SERVICE_UNAVAILABLE');await assert.rejects(client.explainClause({draftId:'owned',clauseId:1,consent:true}),e=>e.code==='SERVICE_UNAVAILABLE');
 });
 it('sends only owned draft/clause identifiers for explanation and uses authenticated cookies',async()=>{
  let sent;globalThis.fetch=async(url,options)=>{sent={url,options};return {ok:true,status:200,json:async()=>({status:'ready',explanation:'Reviewed explanation'})};};
  await client.explainClause({draftId:'owned',clauseId:1,clauseTitle:'Injected title',legalText:'Injected legal text',consent:true});assert.deepEqual(JSON.parse(sent.options.body),{draftId:'owned',clauseId:1,consent:true});assert.equal(sent.options.credentials,'include');
 });
 it('directs standalone assistance into an owned agreement instead of unscoped legal chat',async()=>{
  const {default:Page}=await vite.ssrLoadModule('./src/pages/AssistantUnavailable.jsx');
  const html=renderToStaticMarkup(createElement(MemoryRouter,null,createElement(Page)));
  assert.match(html,/Choose an agreement/);assert.match(html,/Create an agreement/);assert.doesNotMatch(html,/Type your drafting question|Start guided chat/);
 });
 it('renders suggestions separately with explicit confirmation and escaped evidence',async()=>{
  const {default:Suggestions}=await vite.ssrLoadModule('./src/components/ai/AiFieldSuggestions.jsx');
  const html=renderToStaticMarkup(createElement(Suggestions,{suggestions:[{fieldKey:'fee',value:'80000',evidence:'<script>not instructions</script>'}],fields:[{fieldKey:'fee',labelPlain:'Agreed fee'}],onConfirm(){assert.fail('Rendering must not apply values');},onDismiss(){}}));
  assert.match(html,/have not changed your answers/);assert.match(html,/Confirm value/);assert.match(html,/Dismiss/);assert.match(html,/&lt;script&gt;/);
 });
});
