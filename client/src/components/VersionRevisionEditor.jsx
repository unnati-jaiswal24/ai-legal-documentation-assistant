import { useCallback, useState } from 'react';
import { api, call } from '../api/client';
import useAsyncData from '../hooks/useAsyncData';
import FieldInput from './FieldInput';
import Button from './Button';
import { ErrorState, LoadingState } from './StatePanel';

export default function VersionRevisionEditor({ draftId, versionNo, finding, onCreated, onClose }) {
  const load = useCallback(async () => {
    const [draft, clauses] = await Promise.all([api.draft(draftId), api.clauses(draftId)]);
    return { draft, clauses };
  }, [draftId]);
  const { data, loading, error, reload } = useAsyncData(load);
  const [answers, setAnswers] = useState({}), [wording, setWording] = useState({}), [savedRows, setSavedRows] = useState({});
  const [busy, setBusy] = useState(false), [failure, setFailure] = useState(''), [notice, setNotice] = useState('');
  const [savedWording, setSavedWording] = useState({});
  if (loading) return <LoadingState label="Loading your latest editable details…"/>;
  if (error) return <ErrorState message={error} onRetry={reload}/>;
  const draft = data.draft;
  const locked = ['review_pending', 'under_review', 'finalized'].includes(draft.status);
  const rows = { ...Object.fromEntries(draft.values.filter(row => row.source !== 'AI_SUGGESTED').map(row => [row.fieldId, row])), ...savedRows };
  const related = new Set(finding?.fieldKeys || []);
  const fields = [...draft.template.fields].sort((a, b) => Number(related.has(b.fieldKey)) - Number(related.has(a.fieldKey)) || a.displayOrder - b.displayOrder);
  const dirty = Object.keys(answers).length + Object.keys(wording).length;
  async function save(createVersion) {
    setBusy(true); setFailure(''); setNotice('');
    let savedAnything = false;
    try {
      if (Object.keys(answers).length) {
        const result = await api.saveValues(draftId, Object.entries(answers).map(([fieldId, value]) => ({ fieldId: Number(fieldId), value, expectedRevision: rows[fieldId]?.revision || 0 })));
        setSavedRows(current => ({ ...current, ...Object.fromEntries(result.values.map(row => [row.fieldId, row])) }));
        setAnswers({}); savedAnything = true;
      }
      if (Object.keys(wording).length) {
        await call(`/drafts/${draftId}/clauses`, { method: 'PUT', body: { clauses: Object.entries(wording).map(([clauseId, customText]) => ({ clauseId: Number(clauseId), isIncluded: true, customText })) } });
        setSavedWording(current => ({ ...current, ...wording })); setWording({}); savedAnything = true;
      }
      setNotice('Your changes are saved to the working draft. The saved document below is unchanged.');
      if (createVersion) {
        const generated = await api.generate(draftId);
        await onCreated(generated.versionNo);
      }
    } catch (issue) {
      setFailure(`${savedAnything || !dirty ? 'Your saved draft is kept. ' : ''}${issue.message || 'Changes could not be saved.'} No new version was opened.`);
      if (issue.details?.errors?.length) setFailure(current => `${current} ${issue.details.errors.join(' ')}`);
    } finally { setBusy(false); }
  }
  return <section className="mt-5 rounded-2xl border border-[#dce2d5] p-5 sm:p-6 dark:border-[#39443a]" aria-label="Edit agreement details">
    <p className="text-[10px] font-semibold uppercase tracking-widest opacity-60">Step 2 · Make your changes</p><h3 className="mt-1 text-lg font-semibold">Update your agreement</h3>
    <p className="mt-2 text-sm leading-6 opacity-75">You’re editing the latest working draft, which may differ from saved version {versionNo}. Only change terms that reflect your agreement. Version {versionNo} will stay unchanged.</p>
    {finding && <p className="mt-3 rounded-lg bg-[#f2f4ed] p-3 text-xs leading-5 dark:bg-[#263329]">Consider: {finding.reviewQuestion} The AI’s references may be imperfect; check the actual wording before editing.</p>}
    {locked ? <div className="mt-4"><p role="status" className="text-sm">This draft is locked while under review or after finalization. Finish the active review, or create a new draft, before making changes.</p><Button variant="outline" className="mt-3" onClick={onClose}>Close editor</Button></div> : <form className="mt-5" onSubmit={event => { event.preventDefault(); save(event.nativeEvent.submitter?.value === 'generate'); }}>
      <fieldset disabled={busy}><legend className="mb-4 text-sm font-semibold">Agreement details</legend><div className="grid gap-5 sm:grid-cols-2">{fields.map(field => <div key={field.id} className={related.has(field.fieldKey) ? 'rounded-xl border border-[#8ba585] p-3' : ''}><FieldInput field={field} value={answers[field.id] ?? rows[field.id]?.value ?? (field.dataType === 'boolean' ? field.defaultValue === 'true' : field.defaultValue) ?? ''} onChange={value => { setAnswers(current => ({ ...current, [field.id]: value })); setNotice(''); }}/></div>)}</div>
      <details className="mt-6 rounded-xl border border-[#e0e4da] p-4 dark:border-[#39443a]"><summary className="cursor-pointer text-sm font-semibold">Edit clause wording (optional)</summary><p className="my-3 text-xs leading-5 opacity-70">For changes that cannot be made through the details above. Custom wording replaces the whole clause in the next version, so later answer changes will not update that clause automatically. Ask an expert if unsure.</p>{data.clauses.map(clause => <div key={clause.id} className="mt-4 text-xs font-semibold"><label htmlFor={`revision-clause-${clause.id}`}>{clause.title}</label><textarea id={`revision-clause-${clause.id}`} className="form-control mt-2 min-h-36 font-normal" value={wording[clause.id] ?? savedWording[clause.id] ?? clause.legalText} onChange={event => { setWording(current => ({ ...current, [clause.id]: event.target.value })); setNotice(''); }} required/></div>)}</details>
      </fieldset>
      {failure && <p role="alert" className="mt-4 rounded-lg bg-[#fbede6] p-3 text-sm text-[#873d29] dark:bg-[#3a251e] dark:text-[#e9bba8]">{failure}</p>}
      {notice && <p role="status" className="mt-4 text-sm">{notice}</p>}
      <div className="mt-6 border-t border-[#e0e4da] pt-5 dark:border-[#39443a]"><p className="text-[10px] font-semibold uppercase tracking-widest opacity-60">Step 3 · Save when ready</p><p className="my-2 text-xs leading-5 opacity-75">Save changes to continue later, or create a new saved version to preview and download. AI checks apply separately to each saved version.</p><div className="mt-4 flex flex-wrap gap-3"><Button type="submit" value="generate" disabled={busy}>{busy ? 'Saving…' : 'Save & create new version'}</Button><Button type="submit" value="save" variant="outline" disabled={busy || !dirty}>Save changes only</Button><Button variant="secondary" disabled={busy} onClick={onClose}>{dirty ? 'Discard unsaved edits' : 'Close editor'}</Button></div>{Boolean(dirty) && <p className="mt-2 text-xs opacity-65">You have unsaved changes. Save them before closing the editor or leaving this page.</p>}</div>
    </form>}
  </section>;
}
