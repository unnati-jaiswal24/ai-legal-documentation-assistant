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
 it('field inputs render configured textarea/select options and false boolean values safely',()=>{
  const textarea=renderToStaticMarkup(createElement(FieldInput,{field:{id:1,dataType:'textarea',labelPlain:'Details',placeholder:'Write details'},value:'<script>bad</script>',onChange(){}}));assert.match(textarea,/<textarea/);assert.match(textarea,/&lt;script&gt;/);assert.match(textarea,/placeholder="Write details"/);
  const select=renderToStaticMarkup(createElement(FieldInput,{field:{id:2,dataType:'select',options:[{value:'monthly',label:'Monthly'}]},value:'monthly',onChange(){}}));assert.match(select,/Monthly/);
  const boolean=renderToStaticMarkup(createElement(FieldInput,{field:{id:3,dataType:'boolean'},value:'false',onChange(){}}));assert.doesNotMatch(boolean,/checked=""/);
 });
});
