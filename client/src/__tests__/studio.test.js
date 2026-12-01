import { describe,it,before,after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

describe('Template Studio client contracts',()=>{
 let vite,studio,FieldInput,originalFetch;
 before(async()=>{vite=await createServer({server:{middlewareMode:true,hmr:false,ws:false}});studio=await vite.ssrLoadModule('./src/api/studio.js');({default:FieldInput}=await vite.ssrLoadModule('./src/components/FieldInput.jsx'));originalFetch=globalThis.fetch;});
 after(async()=>{globalThis.fetch=originalFetch;await vite.close();});
 it('privileged requests retain cookie auth and never fall back to mock data',async()=>{
  let sent;globalThis.fetch=async(url,options)=>{sent={url,options};return {ok:true,status:200,json:async()=>({status:'DRAFT'})};};
  await studio.studioCall('/templates','POST',{documentTypeId:1});assert.match(sent.url,/\/api\/admin\/templates$/);assert.equal(sent.options.credentials,'include');
  for(const status of [401,403,404,409,503]){globalThis.fetch=async()=>({ok:false,status,json:async()=>({error:'Denied'})});await assert.rejects(studio.studioCall('/templates'),{status});await assert.rejects(studio.reviewCall('/queue'),{status});}
 });
 it('validation, preview clauses and generation preserve server and network failures',async()=>{
  const {api}=await vite.ssrLoadModule('./src/api/client.js');
  for(const status of [401,403,404,422,503]){globalThis.fetch=async()=>({ok:false,status,json:async()=>({error:'Blocked',code:'draft_validation_failed',details:{errors:[{message:'Required clause missing'}]}})});for(const action of ['validate','clauses','generate'])await assert.rejects(api[action]('owned-draft'),{status});}
  globalThis.fetch=async()=>{throw new TypeError('Offline');};await assert.rejects(api.generate('owned-draft'),TypeError);
 });
 it('rule editor and user choices render deterministic precedence and do not preselect recommendations',async()=>{
  const {default:Editor}=await vite.ssrLoadModule('./src/components/TemplateRuleEditor.jsx');
  const {default:Choices}=await vite.ssrLoadModule('./src/components/ClauseChoices.jsx');
  const rule={name:'NDA rule',effect:'RECOMMEND_CLAUSE',conditionJson:{field:'flag',operator:'eq',value:true},targetClauseId:2,message:'Use <reviewed> NDA',priority:0,enabled:true};
  const rules=renderToStaticMarkup(createElement(Editor,{rules:[rule],fields:[{fieldKey:'flag',dataType:'boolean',label:'Confidential?'}],clauses:[{clauseId:2,clauseCode:'NDA',isOptional:true}],disabled:true,onChange(){}}));
  assert.match(rules,/Exclusion takes precedence/);assert.match(rules,/Rule name/);assert.match(rules,/<fieldset disabled=""/);assert.match(rules,/&lt;reviewed&gt;/);
  const markup=renderToStaticMarkup(createElement(Choices,{draftId:'x',clauses:[{clauseId:1,title:'Mandatory',isOptional:false},{clauseId:2,title:'NDA',isOptional:true}],saved:[],evaluation:{decisions:[{clauseId:1,effect:'MANDATORY',reasons:[]},{clauseId:2,effect:'RECOMMEND_CLAUSE',reasons:[rule]}],matchedRules:[rule]},onSaved(){},onDirty(){}}));
  assert.equal((markup.match(/checked=""/g)||[]).length,1);assert.match(markup,/Use &lt;reviewed&gt; NDA/);assert.match(markup,/Save clause choices/);
  const converted=studio.configFromTemplate({revision:1,documentType:{typeName:'Test'},states:[],fields:[],clauses:[],rules:[{...rule,ruleId:9,templateId:4}]});assert.deepEqual(converted.rules,[rule]);
 });
 it('field inputs render configured textarea/select options and false boolean values safely',()=>{
  const textarea=renderToStaticMarkup(createElement(FieldInput,{field:{id:1,dataType:'textarea',labelPlain:'Details',placeholder:'Write details'},value:'<script>bad</script>',onChange(){}}));assert.match(textarea,/<textarea/);assert.match(textarea,/&lt;script&gt;/);assert.match(textarea,/placeholder="Write details"/);
  const select=renderToStaticMarkup(createElement(FieldInput,{field:{id:2,dataType:'select',options:[{value:'monthly',label:'Monthly'}]},value:'monthly',onChange(){}}));assert.match(select,/Monthly/);
  const boolean=renderToStaticMarkup(createElement(FieldInput,{field:{id:3,dataType:'boolean'},value:'false',onChange(){}}));assert.doesNotMatch(boolean,/checked=""/);
 });
});
