import Button from '../Button';
import Card from '../Card';
export default function AiFieldSuggestions({suggestions,fields,onConfirm,onDismiss,busy=false,error='',onReload}) {
  if(!suggestions.length&&!error)return null;
  return <Card id="ai-field-suggestions" className="mb-5 p-5" aria-label="AI suggestions"><h2 className="text-sm font-semibold">Review AI suggestions</h2><p className="my-3 text-xs leading-5">These suggestions have not changed your answers. Confirm and save a value to use it. Other questionnaire edits still need Save progress.</p>
    {error&&<div role="alert" className="mb-3 text-xs text-red-700"><p>{error}</p>{onReload&&<button type="button" className="mt-2 underline" disabled={busy} onClick={onReload}>Reload saved answers and suggestions</button>}</div>}
    <div className="grid gap-4">{suggestions.map(s=>{
      const f=fields.find(f=>(f.fieldKey||f.field_key)===s.fieldKey),persisted=Boolean(s.suggestionId);
      return <div key={s.suggestionId||s.fieldKey} className="rounded-xl border border-[#dfe2d9] p-4 text-xs"><h3 className="font-semibold">{f?.labelPlain||s.fieldKey}</h3><p className="my-2 break-words">{String(s.value)}</p>{s.evidence&&<p className="mb-2 break-words">From your message: “{s.evidence}”</p>}{s.isStale&&<p className="mb-2">The saved answer changed after this suggestion. Dismiss it or request a new suggestion.</p>}{!persisted&&<p className="mb-2">Development example only. Enter the value manually to use it.</p>}<div className="flex flex-wrap gap-2"><Button type="button" size="sm" disabled={busy||!persisted||s.isStale} onClick={()=>onConfirm(s)}>Confirm and save value</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>onDismiss(s)}>Dismiss</Button></div></div>;
    })}</div>
  </Card>;
}
