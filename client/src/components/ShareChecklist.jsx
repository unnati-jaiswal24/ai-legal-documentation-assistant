import { useEffect, useRef, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import Button from './Button';

export const shareChecklist = [
  'Check names, dates, amounts, and the scope of work.',
  'Confirm state-specific requirements before signing.',
  'Make sure both parties agree to the final wording.',
  'Each party keeps a signed copy.',
];

function ShareChecklistDialog({ actionLabel, onConfirm, onCancel }) {
  const dialog = useRef(null);
  const [checked, setChecked] = useState({}), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const complete = shareChecklist.every((_, index) => checked[index]);
  useEffect(() => {
    const previous = document.activeElement, element = dialog.current;
    element.showModal();
    return () => { element.close(); previous?.focus(); };
  }, []);
  async function confirm() {
    if (!complete || busy) return;
    setBusy(true); setError('');
    try { await onConfirm(); onCancel(); }
    catch (failure) { setError(failure.message || 'This action could not be completed.'); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }} aria-labelledby="share-checklist-title" aria-describedby="share-checklist-description" className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-[#dfe4d8] bg-[#fffefa] p-6 text-[#354136] shadow-2xl backdrop:bg-black/60 dark:border-[#39443a] dark:bg-[#1b231c] dark:text-[#e0e6df]">
    <div className="flex items-center gap-3"><ShieldCheck size={23}/><h2 id="share-checklist-title" className="text-lg font-semibold">Before you share</h2></div>
    <p id="share-checklist-description" className="mt-3 text-sm leading-6 opacity-80">Confirm all four points to continue. This check is required each time you download an agreement or send it to an expert.</p>
    <p className="my-4 text-xs font-semibold" aria-live="polite">{Object.values(checked).filter(Boolean).length} of 4 confirmed</p>
    <fieldset disabled={busy} className="space-y-3">{shareChecklist.map((item, index) => <label key={item} className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#e0e5d9] p-3 text-sm leading-6 dark:border-[#39443a]"><input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-[#45674c]" checked={Boolean(checked[index])} onChange={event => setChecked(current => ({...current, [index]:event.target.checked}))}/><span>{item}</span></label>)}</fieldset>
    <p className="mt-4 text-xs leading-5 opacity-65">Legal requirements can vary by state and situation. Consult a qualified advocate where needed.</p>
    {error && <p role="alert" className="mt-3 text-sm text-[#a14f3d] dark:text-[#e3a18d]">{error}</p>}
    <div className="mt-6 flex flex-wrap justify-end gap-3"><Button variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button><Button onClick={confirm} disabled={!complete || busy}>{busy ? 'Please wait…' : actionLabel}</Button></div>
  </dialog>;
}

export function useShareChecklist() {
  const [pending, setPending] = useState(null);
  return {
    confirmShare: (onConfirm, actionLabel) => setPending({onConfirm, actionLabel}),
    checklistDialog: pending ? <ShareChecklistDialog {...pending} onCancel={() => setPending(null)}/> : null,
  };
}

export function ChecklistDownload({ href, filename = 'agreement.pdf', children, className }) {
  const {confirmShare, checklistDialog} = useShareChecklist();
  async function download() {
    const response = await fetch(href, {credentials:'include'});
    if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || 'The agreement could not be downloaded.'); }
    const blob = await response.blob(), url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <><button type="button" className={className} onClick={() => confirmShare(download, 'Download agreement')}>{children}</button>{checklistDialog}</>;
}
