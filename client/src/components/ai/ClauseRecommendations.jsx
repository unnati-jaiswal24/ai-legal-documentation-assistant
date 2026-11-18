import { useState } from 'react';
import Button from '../Button';
import { call } from '../../api/client';
export default function ClauseRecommendations({draftId,clauses,evaluation,onChoose,disabled=false}) {
 const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[items,setItems]=useState(null);
 async function request(){setBusy(true);setError('');setItems(null);try{const r=await call('/ai/recommend-clauses',{method:'POST',body:{draftId,consent:true}});setItems(r.recommendations);}catch(e){setError(e.message||'Recommendations are unavailable.');}finally{setBusy(false);}}
 return <section className="mt-5 border-t border-[#dfe2d9] pt-4"><h3 className="text-sm font-semibold">Optional clause suggestions</h3><label className="my-3 flex items-start gap-2 text-xs leading-5"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I agree to let the local AI use saved non-identifier answers and eligible reviewed clauses to suggest optional choices. Unsaved edits are not included.</label><Button variant="outline" disabled={!consent||busy||disabled} onClick={request}>{busy?'Checking saved answers…':'Suggest optional clauses'}</Button>{error&&<p className="mt-3 text-xs text-red-700" role="alert">{error}</p>}
 {items?.length===0&&<p className="mt-3 text-xs">No additional suggestions are available. You can choose clauses manually.</p>}
 {items?.map(r=>{const c=clauses.find(c=>c.clauseId===r.clauseId);if(!c?.isOptional||evaluation?.decisions.find(d=>d.clauseId===r.clauseId)?.effect!=='OPTIONAL')return null;return <div key={r.templateClauseId} className="mt-3 rounded-xl border border-[#dfe2d9] p-3 text-xs"><h4 className="font-semibold">{r.recommended?'Recommended by assistant':'Assistant suggests leaving out'}: {c.title}</h4><p className="my-2">{r.reason}</p><p className="mb-2">Based on: {r.evidenceFieldKeys.map(k=>k.replaceAll('_',' ')).join(', ')}</p><div className="flex flex-wrap gap-2"><Button size="sm" disabled={disabled} onClick={()=>onChoose(r.clauseId,true)}>Include clause</Button><Button size="sm" variant="outline" disabled={disabled} onClick={()=>onChoose(r.clauseId,false)}>Don’t include</Button></div></div>;})}
 {items&&<p className="mt-3 text-xs">Suggestions are advisory. Your choices take effect only after Save clause choices.</p>}
 </section>;
}
