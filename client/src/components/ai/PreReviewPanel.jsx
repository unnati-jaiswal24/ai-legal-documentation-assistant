import { useState } from 'react';
import { Sparkles, ChevronRight, PencilLine } from 'lucide-react';
import { call } from '../../api/client';
import Button from '../Button';

const categoryLabels = { INTELLECTUAL_PROPERTY: 'Ownership of the work', TERMINATION: 'Ending the agreement', PAYMENT: 'Payments', SCOPE: 'Work and deliverables', CONFIDENTIALITY: 'Confidentiality', LIABILITY: 'Responsibility and liability', DISPUTE_RESOLUTION: 'Resolving disputes' };
export function PreReviewFindings({ result, onEdit }) {
  return <div className="mt-5">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h4 className="text-base font-semibold">{result.findings.length ? `${result.findings.length} point${result.findings.length === 1 ? '' : 's'} to look at` : 'AI check complete'}</h4><span className="text-xs opacity-65">For version {result.versionNo}</span></div>
    <p className="mb-4 text-xs leading-5 opacity-75">These are questions to consider, not confirmed problems. AI observations do not approve the agreement or replace an expert’s review.</p>
    {!result.findings.length && <p className="rounded-xl bg-[#edf2eb] p-4 text-sm dark:bg-[#263329]">No additional points were raised. This does not establish legal validity or completeness.</p>}
    <div className="space-y-3">{result.findings.map((finding, index) => <details key={finding.id} className="group rounded-xl border border-[#dfe3da] bg-white dark:border-[#39443a] dark:bg-[#19221b]">
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#f4efe2] text-xs text-[#82612c] dark:bg-[#423821] dark:text-[#e3ca97]">{index + 1}</span><span className="flex-1 text-sm font-semibold">{categoryLabels[finding.category] || finding.category.replaceAll('_', ' ').toLowerCase()}</span><span className="text-xs opacity-65">{finding.severity === 'WARNING' ? 'Worth checking' : 'For your attention'}</span><ChevronRight size={16} className="shrink-0 transition-transform group-open:rotate-90"/></summary>
      <div className="border-t border-[#e5e8df] px-4 pb-5 pt-4 text-sm leading-6 dark:border-[#354036]">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide opacity-60">What the AI noticed</p><p>{finding.message}</p>
        <p className="mb-1 mt-4 text-[10px] font-semibold uppercase tracking-wide opacity-60">What to consider</p><p>{finding.reviewQuestion}</p>
        {onEdit && <Button variant="secondary" size="sm" className="mt-4" onClick={() => onEdit(finding)}><PencilLine size={13}/> Update agreement details</Button>}
        <details className="mt-4 text-xs"><summary className="cursor-pointer app-link">View the referenced wording</summary><p className="mt-2 opacity-65">Clause{finding.clauseIds.length === 1 ? '' : 's'} {finding.clauseIds.join(', ')} · References supplied to the AI</p>{result.sources.filter(source => finding.sourceIds.includes(source.sourceId)).map(source => <blockquote key={source.sourceId} className="mt-3 border-l-2 border-[#a9bba5] pl-3"><p className="font-semibold">{source.citation.title || `${source.citation.actName}, ${source.citation.sectionNo}`}</p><p className="mt-1 whitespace-pre-wrap">{source.content}</p></blockquote>)}</details>
      </div>
    </details>)}</div>
  </div>;
}
export default function PreReviewPanel({ draftId, versionNo, contentHash, onEdit }) {
  const [consent, setConsent] = useState(false), [busy, setBusy] = useState(false), [result, setResult] = useState(null), [error, setError] = useState(''), [checks, setChecks] = useState([]);
  async function run() {
    setBusy(true); setError(''); setChecks([]);
    try {
      const response = await call(`/ai/drafts/${draftId}/pre-review`, { method: 'POST', body: { versionNo, consent: true } });
      if (response.status !== 'ready' || response.versionNo !== versionNo || response.contentHash !== contentHash) throw new Error('The returned review does not match this saved version.');
      setResult(response);
    } catch (failure) { setError(failure.message || 'AI check is unavailable.'); setChecks(failure.details?.errors || []); }
    finally { setBusy(false); }
  }
  return <section className="rounded-2xl border border-[#dce4d7] bg-[#f5f7f1] p-5 sm:p-6 dark:border-[#354537] dark:bg-[#202c22]" aria-label="AI agreement check">
    <div className="flex items-start gap-3"><span className="rounded-xl bg-[#e4ecdf] p-2.5 dark:bg-[#354a38]"><Sparkles size={19}/></span><div><p className="text-[10px] font-semibold uppercase tracking-widest opacity-60">Step 1 · Check</p><h3 className="mt-1 text-lg font-semibold">A second look before you share</h3><p className="mt-2 max-w-2xl text-sm leading-6 opacity-80">AI can highlight terms worth discussing, such as payments, ownership and notice periods. You decide what to change.</p></div></div>
    <p className="my-4 text-xs leading-5 opacity-70">Checking saved version {versionNo} only. Edits made after generation are not included.</p>
    <label className="flex cursor-pointer items-start gap-3 text-xs leading-5"><input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-[#45674c]" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)}/><span>I agree to send a redacted copy to the AI service and save its observations for my assigned expert. When Groq is used, this copy is sent to Groq outside our server.</span></label>
    <details className="ml-7 mt-2 text-xs opacity-75"><summary className="cursor-pointer">What is shared?</summary><p className="mt-2 max-w-xl leading-5">This saved version and its source context are sent for analysis. With Groq enabled, this content leaves our server and is processed by Groq. Common identifiers are masked, but redaction is not exhaustive. The observations and cited context are saved and shared with the expert assigned to this version. This is optional and does not replace human review.</p></details>
    <div className="mt-4 flex flex-wrap items-center gap-3"><Button disabled={!consent || busy} onClick={run}>{busy ? 'Checking your agreement…' : result ? 'Check this version again' : 'Check my agreement'}</Button></div>
    {busy && <p role="status" className="mt-3 text-xs">Reading saved clauses and checking consistency. You can continue when the check finishes.</p>}
    {error && <div role="alert" className="mt-4 rounded-xl border border-[#d9b7a8] p-4 text-sm"><p className="font-semibold">The AI check could not finish</p><p className="mt-1">{error}</p><ul className="mt-2">{checks.map((check, index) => <li key={index}>{check}</li>)}</ul><p className="mt-2 text-xs">You can still edit your details or request an expert review. {result && 'The previous results below are still shown.'}</p></div>}
    {result && <PreReviewFindings result={result} onEdit={onEdit}/>}
  </section>;
}
