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
 it('intake acknowledges the current persistence notice before requesting proposals',async()=>{
  let sent;globalThis.fetch=async(url,options)=>{sent={url,options};return {ok:true,status:200,json:async()=>({status:'ready',fieldSuggestions:[]})};};
  await client.sendIntakeChat({draftId:'owned-draft',message:'The fee is INR 5000',history:[],consent:true});assert.equal(JSON.parse(sent.options.body).consentVersion,'ai-consent:v4');assert.equal(sent.options.credentials,'include');
 });
 it('confirmation sends an opaque proposal ID and expected revision, never client-authored provenance',async()=>{
  const api=await vite.ssrLoadModule('./src/api/drafts.js');let sent;
  globalThis.fetch=async(url,options)=>{sent={url,options};return {ok:true,status:200,json:async()=>({status:'CONFIRMED',answer:{value:'5000',source:'USER_CONFIRMED_AI',revision:2}})};};
  const result=await api.confirmFieldSuggestion('owned','proposal',1);assert.match(sent.url,/owned\/field-suggestions\/proposal\/confirm$/);assert.deepEqual(JSON.parse(sent.options.body),{expectedRevision:1});assert.equal(sent.options.credentials,'include');assert.equal(result.answer.source,'USER_CONFIRMED_AI');
  await api.dismissFieldSuggestion('owned','proposal');assert.deepEqual(JSON.parse(sent.options.body),{});
  for(const status of [401,404,409,503]){globalThis.fetch=async()=>({ok:false,status,json:async()=>({error:'Unavailable'})});await assert.rejects(api.confirmFieldSuggestion('owned','proposal',1),{status});await assert.rejects(api.fieldSuggestions('owned'),{status});}
 });
 it('stale proposals cannot be confirmed and accepted AI provenance is visible without inventing legacy history',async()=>{
  const {default:Suggestions}=await vite.ssrLoadModule('./src/components/ai/AiFieldSuggestions.jsx');const {default:Provenance}=await vite.ssrLoadModule('./src/components/AnswerProvenance.jsx');
  const html=renderToStaticMarkup(createElement(Suggestions,{suggestions:[{suggestionId:'id',fieldKey:'fee',value:'5000',isStale:true}],fields:[],onConfirm(){assert.fail('Must not apply while rendering');},onDismiss(){}}));assert.match(html,/saved answer changed/);assert.match(html,/disabled=""/);
  assert.match(renderToStaticMarkup(createElement(Provenance,{answer:{source:'USER_CONFIRMED_AI',confirmedAt:'2026-11-17T00:00:00Z'}})),/AI value confirmed/);
  assert.match(renderToStaticMarkup(createElement(Provenance,{answer:{source:'USER',confirmedAt:null}})),/Previously saved answer/);
 });
 it('directs standalone assistance into an owned agreement instead of unscoped legal chat',async()=>{
  const {default:Page}=await vite.ssrLoadModule('./src/pages/AssistantUnavailable.jsx');
  const html=renderToStaticMarkup(createElement(MemoryRouter,null,createElement(Page)));
  assert.match(html,/Choose an agreement/);assert.match(html,/Create an agreement/);assert.doesNotMatch(html,/Type your drafting question|Start guided chat/);
 });
 it('optional recommendations require separate consent and do not select clauses during rendering',async()=>{
  const {default:Panel}=await vite.ssrLoadModule('./src/components/ai/ClauseRecommendations.jsx');
  const html=renderToStaticMarkup(createElement(Panel,{draftId:'owned',clauses:[],evaluation:{decisions:[]},onChoose(){assert.fail('Rendering must not select a clause');}}));assert.match(html,/Unsaved edits are not included/);assert.match(html,/Suggest optional clauses/);assert.match(html,/disabled=""/);
 });
 it('production browser auth uses cookies and fails closed without bearer or mock login',async()=>{
  const auth=await vite.ssrLoadModule('./src/api/auth.js');let options;
  globalThis.fetch=async(_url,o)=>{options=o;return {ok:true,status:200,json:async()=>({user:{id:'owned'}})};};await auth.login({email:'synthetic@example.invalid',password:'Synthetic-password-123'});assert.equal(options.credentials,'include');assert.equal(options.headers.Authorization,undefined);
  globalThis.fetch=async()=>({ok:false,status:503,json:async()=>({error:'Offline'})});await assert.rejects(auth.login({email:'synthetic@example.invalid',password:'Synthetic-password-123'}),{status:503});
  const api=await vite.ssrLoadModule('./src/api/client.js');await assert.rejects(api.withMock(()=>Promise.reject(new Error('Offline')),()=>({success:true})),/Offline/);
 });
 it('human review never fabricates success or history after server failure',async()=>{
  const api=await vite.ssrLoadModule('./src/api/client.js');
  for(const status of [401,403,404,409,503]){globalThis.fetch=async()=>({ok:false,status,json:async()=>({error:'Review unavailable'})});await assert.rejects(api.api.reviewRequests(),{status});await assert.rejects(api.api.createReviewRequest({draftId:'owned',versionNo:1,description:'Review this version'}),{status});await assert.rejects(api.api.updateReviewRequest('request',{status:'accepted'}),{status});}
 });
 it('pre-review requires explicit consent and labels the exact saved version',async()=>{
  const {default:Panel}=await vite.ssrLoadModule('./src/components/ai/PreReviewPanel.jsx');
  const html=renderToStaticMarkup(createElement(Panel,{draftId:'owned',versionNo:7,contentHash:'hash'}));assert.match(html,/saved version 7/);assert.match(html,/Edits made after generation are not included/);assert.match(html,/disabled=""/);assert.match(html,/redaction is not exhaustive/);
 });
 it('pre-review findings are escaped, cited and advisory; an empty list never signals approval',async()=>{
  const {PreReviewFindings}=await vite.ssrLoadModule('./src/components/ai/PreReviewPanel.jsx');
  const result={versionNo:1,findings:[{id:'one',category:'SCOPE',severity:'NOTE',clauseIds:[1],fieldKeys:[],message:'<script>bad</script>',reviewQuestion:'Review the scope?',sourceIds:['s1']}],sources:[{sourceId:'s1',citation:{title:'Saved clause'},content:'<source>'},{sourceId:'unused',citation:{title:'UNCITED'},content:'Unused'}]};
  const html=renderToStaticMarkup(createElement(PreReviewFindings,{result}));assert.match(html,/&lt;script&gt;/);assert.match(html,/&lt;source&gt;/);assert.doesNotMatch(html,/UNCITED/);assert.match(html,/do not approve/);
  const empty=renderToStaticMarkup(createElement(PreReviewFindings,{result:{...result,findings:[]}}));assert.match(empty,/does not establish legal validity/);
 });
 it('document preview renders frozen clause text and signatures without executable HTML or markdown headings',async()=>{
  const {default:Document}=await vite.ssrLoadModule('./src/components/DocumentPreview.jsx');
  const version={versionNo:4,contentJson:{template:{documentType:'Saved agreement'},fields:{client_name:'Saved client',freelancer_name:'Saved freelancer',effective_date:'2026-11-19'},clauses:[{clauseId:1,title:'Terms',legalText:'Saved **important** terms. <script>bad</script>'}]}};
  const html=renderToStaticMarkup(createElement(Document,{version}));assert.match(html,/<strong>important<\/strong>/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);assert.match(html,/Saved client/);assert.match(html,/Saved freelancer/);assert.match(html,/Signature:/);assert.match(html,/Read-only/);assert.doesNotMatch(html,/###|\*\*important/);
 });
 it('notification destinations stay on known internal review and consultation routes',async()=>{
  const {notificationHref}=await vite.ssrLoadModule('./src/notifications/NotificationsContext.jsx');
  assert.equal(notificationHref({href:'/reviews/00000000-0000-0000-0000-000000000003#review-conversation'}),'/reviews/00000000-0000-0000-0000-000000000003#review-conversation');
  assert.equal(notificationHref({href:'/consultations?chat=12'}),'/consultations?chat=12');
  for(const href of ['javascript:alert(1)','//example.com','https://example.com','/admin/users','/reviews/00000000-0000-0000-0000-000000000003#unexpected'])assert.equal(notificationHref({href}),null);
 });
 it('renders suggestions separately with explicit confirmation and escaped evidence',async()=>{
  const {default:Suggestions}=await vite.ssrLoadModule('./src/components/ai/AiFieldSuggestions.jsx');
  const html=renderToStaticMarkup(createElement(Suggestions,{suggestions:[{fieldKey:'fee',value:'80000',evidence:'<script>not instructions</script>'}],fields:[{fieldKey:'fee',labelPlain:'Agreed fee'}],onConfirm(){assert.fail('Rendering must not apply values');},onDismiss(){}}));
  assert.match(html,/have not changed your answers/);assert.match(html,/Confirm and save value/);assert.match(html,/Dismiss/);assert.match(html,/&lt;script&gt;/);
 });
});
