import { useState } from 'react';
import Button from './Button';
const input = 'w-full rounded-lg border border-[#dfe2d9] bg-transparent p-2 text-sm';
const operators = ['eq','neq','gt','gte','lt','lte','in','present','not_present','contains'];
function Control({ label, children }) { return <label className="grid gap-1 text-xs">{label}{children}</label>; }
function initialValue(f) { return f?.dataType === 'boolean' ? true : ['number','amount'].includes(f?.dataType) ? 1 : f?.dataType === 'select' ? f.options[0]?.value || '' : ''; }
export function RuleEditor({ rule, fields, clauses, onChange, onRemove }) {
  const grouped = Boolean(rule.conditionJson?.all || rule.conditionJson?.any || rule.conditionJson?.not);
  const [useJson, setAdvanced] = useState(grouped);
  const advanced = grouped || useJson;
  const [jsonInput, setJsonInput] = useState({ source: rule.conditionJson, text: JSON.stringify(rule.conditionJson, null, 2) });
  const json = jsonInput.source === rule.conditionJson ? jsonInput.text : JSON.stringify(rule.conditionJson, null, 2);
  const [error, setError] = useState('');
  const set = (key, value) => onChange({ ...rule, [key]: value });
  const c = rule.conditionJson;
  const field = fields.find(f => f.fieldKey === c?.field);
  function condition(next) { set('conditionJson', next); setJsonInput({source:next,text:JSON.stringify(next, null, 2)}); }
  return <fieldset className="grid gap-3 rounded-xl border border-[#dfe2d9] p-4">
    <legend className="px-2 text-sm font-semibold">{rule.name || 'New rule'}</legend>
    <div className="grid gap-3 sm:grid-cols-2">
      <Control label="Rule name"><input className={input} value={rule.name} onChange={e=>set('name',e.target.value)}/></Control>
      <Control label="Effect"><select className={input} value={rule.effect} onChange={e=>onChange({...rule,effect:e.target.value,targetClauseId:e.target.value==='WARNING'?null:rule.targetClauseId})}>{['REQUIRE_CLAUSE','RECOMMEND_CLAUSE','EXCLUDE_CLAUSE','WARNING'].map(e=><option key={e}>{e}</option>)}</select></Control>
      {rule.effect!=='WARNING'&&<Control label="Target clause"><select className={input} value={rule.targetClauseId??''} onChange={e=>set('targetClauseId',e.target.value?Number(e.target.value):null)}><option value="">Choose clause</option>{clauses.map(c=><option key={c.clauseId} value={c.clauseId}>{c.clauseCode}{!c.isOptional?' (mandatory)':''}</option>)}</select></Control>}
      <Control label="Priority"><input className={input} type="number" min="0" max="10000" value={rule.priority} onChange={e=>set('priority',Number(e.target.value))}/></Control>
      <label className="self-center text-xs"><input type="checkbox" checked={rule.enabled} onChange={e=>set('enabled',e.target.checked)}/> Enabled</label>
    </div>
    <Control label="Explanation shown to users"><textarea className={input} value={rule.message} onChange={e=>set('message',e.target.value)} rows={2}/></Control>
    {!advanced&&<div className="grid gap-3 sm:grid-cols-2">
      <Control label="Condition field"><select className={input} value={c.field||''} onChange={e=>condition({field:e.target.value,operator:'eq',value:initialValue(fields.find(f=>f.fieldKey===e.target.value))})}><option value="">Choose field</option>{fields.map(f=><option key={f.fieldKey} value={f.fieldKey}>{f.label || f.fieldKey}</option>)}</select></Control>
      <Control label="Operator"><select className={input} value={c.operator||'eq'} onChange={e=>condition({field:c.field,operator:e.target.value,...(['present','not_present'].includes(e.target.value)?{}:{value:e.target.value==='in'?[initialValue(field)]:initialValue(field)})})}>{operators.map(o=><option key={o}>{o}</option>)}</select></Control>
      {!['present','not_present'].includes(c.operator)&&<Control label={c.operator==='in'?'Allowed values (JSON array)':'Comparison value'}>{c.operator==='in'?<ArrayValue key={c.field} value={c.value} onChange={v=>condition({...c,value:v})}/>:field?.dataType==='boolean'?<select className={input} value={String(c.value)} onChange={e=>condition({...c,value:e.target.value==='true'})}><option value="true">Yes</option><option value="false">No</option></select>:field?.dataType==='select'?<select className={input} value={c.value} onChange={e=>condition({...c,value:e.target.value})}>{field.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>:<input className={input} type={['number','amount'].includes(field?.dataType)?'number':field?.dataType==='date'?'date':'text'} value={c.value??''} onChange={e=>condition({...c,value:['number','amount'].includes(field?.dataType)?Number(e.target.value):e.target.value})}/>}</Control>}
    </div>}
    <button type="button" className="text-left text-xs underline" onClick={()=>{if(grouped&&advanced){setError('Grouped conditions use the JSON editor.');return;}setAdvanced(!advanced);setError('');}}>{advanced?'Use simple condition':'Edit condition JSON / groups'}</button>
    {advanced&&<><Control label="Condition JSON"><textarea className={input} rows={7} value={json} onChange={e=>setJsonInput({source:rule.conditionJson,text:e.target.value})}/></Control><Button variant="outline" onClick={()=>{try{const value=JSON.parse(json);if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();condition(value);setError('');}catch{setError('Enter a JSON condition object before applying.');}}}>Apply condition JSON</Button><p className="text-xs">Use all/any arrays or a not object. Apply JSON, then save to validate references and types.</p></>}
    {error&&<p role="alert" className="text-xs text-red-700">{error}</p>}
    <button type="button" className="text-left text-xs underline" onClick={onRemove}>Remove rule</button>
  </fieldset>;
}
function ArrayValue({value,onChange}) {
  const [draft,setDraft]=useState({source:value,text:JSON.stringify(value),error:''});
  const text=draft.source===value?draft.text:JSON.stringify(value);
  function edit(text) {
    let next=text,error='';
    try { next=JSON.parse(text);if(!Array.isArray(next))throw new Error(); }
    catch { next=text;error='Enter a JSON array.'; }
    setDraft({source:next,text,error});onChange(next);
  }
  return <><input className={input} value={text} onChange={e=>edit(e.target.value)}/>{draft.source===value&&draft.error&&<span role="alert">{draft.error}</span>}</>;
}
export default function TemplateRuleEditor({rules,fields,clauses,onChange,disabled}) {
  return <fieldset disabled={disabled} className="grid gap-4"><p className="text-xs leading-5">Exclusion takes precedence over requirement and recommendation. Mandatory clauses cannot be excluded. Priority orders explanations. Recommendations require the user’s selection.</p>
    {rules.map((r,i)=><RuleEditor key={i} rule={r} fields={fields} clauses={clauses} onChange={v=>onChange(rules.map((r,j)=>i===j?v:r))} onRemove={()=>onChange(rules.filter((_,j)=>i!==j))}/>)}
    <Button variant="outline" onClick={()=>onChange([...rules,{name:'',effect:'RECOMMEND_CLAUSE',conditionJson:{field:fields[0]?.fieldKey||'',operator:'eq',value:initialValue(fields[0])},targetClauseId:null,message:'',priority:0,enabled:true}])}>Add rule</Button>
  </fieldset>;
}
