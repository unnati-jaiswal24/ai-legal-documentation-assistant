import ClauseRecommendations from './ai/ClauseRecommendations';
import { useState } from 'react';
import Button from './Button';
import Card from './Card';
import { saveClauses } from '../api/drafts';

const effectLabel = { MANDATORY: 'Mandatory', OPTIONAL: 'Optional', REQUIRE_CLAUSE: 'Required', RECOMMEND_CLAUSE: 'Recommended', EXCLUDE_CLAUSE: 'Excluded' };

export default function ClauseChoices({ draftId, clauses, saved, evaluation, onSaved, onDirty }) {
  const [choices, setChoices] = useState(()=>Object.fromEntries(saved.map(c=>[c.clauseId,c.isIncluded])));
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  async function save() {
    setBusy(true); setError('');
    try { await saveClauses(draftId,clauses.filter(c=>c.isOptional).map(c=>({clauseId:c.clauseId,isIncluded:choices[c.clauseId]===true,...(saved.find(s=>s.clauseId===c.clauseId)?.customText?{customText:saved.find(s=>s.clauseId===c.clauseId).customText}:{})}))); await onSaved(); }
    catch(e) { setError(e.message || 'Could not save clause choices.'); }
    finally { setBusy(false); }
  }
  return <Card className="mb-5 p-5 sm:p-7"><h2 className="text-sm font-semibold">Clause choices</h2><p className="my-3 text-xs leading-5">Required clauses must be selected to generate. Recommendations are suggestions; choose whether to include them. Excluded clauses cannot appear in the agreement.</p>
    <div className="grid gap-4">{clauses.map(c=>{
      const decision=evaluation?.decisions.find(d=>d.clauseId===c.clauseId);
      const checked=!c.isOptional||choices[c.clauseId]===true;
      return <div key={c.clauseId} className="border-b border-[#dfe2d9] pb-3 text-xs"><label className="flex items-start gap-2"><input type="checkbox" checked={checked} disabled={busy||!c.isOptional||(decision?.effect==='EXCLUDE_CLAUSE'&&!checked)} onChange={e=>{setChoices({...choices,[c.clauseId]:e.target.checked});onDirty(true);}}/><span>{c.title} <span className="font-semibold">({effectLabel[decision?.effect]||'Optional'})</span></span></label>{decision?.reasons.map(r=><p className="mt-1 pl-5" key={r.name}>{effectLabel[r.effect]}: {r.message}</p>)}</div>;
    })}</div>
    {evaluation?.matchedRules.filter(r=>r.effect==='WARNING').map(r=><p className="mt-3 text-xs" key={r.name}>{r.message}</p>)}
    <ClauseRecommendations key={draftId} draftId={draftId} clauses={clauses} evaluation={evaluation} disabled={busy} onChoose={(clauseId,value)=>{const d=evaluation?.decisions.find(d=>d.clauseId===clauseId);if(d?.effect!=='OPTIONAL')return;setChoices(current=>({...current,[clauseId]:value}));onDirty(true);}}/>
    {error&&<p className="mt-3 text-xs text-red-700" role="alert">{error}</p>}
    <Button className="mt-4" disabled={busy} onClick={save}>{busy?'Saving…':'Save clause choices'}</Button>
  </Card>;
}
