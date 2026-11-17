import Button from '../Button';
import Card from '../Card';
export default function AiFieldSuggestions({suggestions,fields,onConfirm,onDismiss}) {
  if(!suggestions.length)return null;
  return <Card id="ai-field-suggestions" className="mb-5 p-5" aria-label="AI suggestions"><h2 className="text-sm font-semibold">Review AI suggestions</h2><p className="my-3 text-xs leading-5">These values have not changed your answers. Confirm each value you want to use, then save the questionnaire.</p>
    <div className="grid gap-4">{suggestions.map(s=>{
      const f=fields.find(f=>(f.fieldKey||f.field_key)===s.fieldKey);
      return <div key={s.fieldKey} className="rounded-xl border border-[#dfe2d9] p-4 text-xs"><h3 className="font-semibold">{f?.labelPlain||s.fieldKey}</h3><p className="my-2 break-words">{String(s.value)}</p>{s.evidence&&<p className="mb-2 break-words">From your message: “{s.evidence}”</p>}<div className="flex flex-wrap gap-2"><Button type="button" size="sm" onClick={()=>onConfirm(s)}>Confirm value</Button><Button type="button" size="sm" variant="outline" onClick={()=>onDismiss(s.fieldKey)}>Dismiss</Button></div></div>;
    })}</div>
  </Card>;
}
