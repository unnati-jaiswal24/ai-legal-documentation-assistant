import { useCallback, useEffect, useRef, useState } from 'react';
import PreReviewPanel from './ai/PreReviewPanel';
import VersionRevisionEditor from './VersionRevisionEditor';
import DocumentPreview from './DocumentPreview';
import Button from './Button';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldCheck, Download } from 'lucide-react';
import { API, api } from '../api/client';
import { ChecklistDownload } from './ShareChecklist';
import useAsyncData from '../hooks/useAsyncData';
import { ErrorState, LoadingState } from './StatePanel';
export default function SavedVersionWorkspace({ draftId, version, onCreated, latestVersionNo = version.versionNo, onViewLatest }) {
  const [editing, setEditing] = useState(false), [finding, setFinding] = useState(null);
  const loadDraft = useCallback(() => api.draft(draftId), [draftId]);
  const {data: draft, loading: draftLoading, error: draftError, reload: reloadDraft} = useAsyncData(loadDraft);
  const editor = useRef(null);
  useEffect(() => { if (editing) editor.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [editing, finding]);
  function edit(selected) { setFinding(selected || null); setEditing(true); }
  return <div className="mt-5">
    <PreReviewPanel draftId={draftId} versionNo={version.versionNo} contentHash={version.contentHash} onEdit={edit}/>
    {!editing && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e0e4da] p-4 dark:border-[#39443a]"><div><p className="text-[10px] font-semibold uppercase tracking-widest opacity-60">Step 2 · Edit if needed</p><p className="mt-1 text-sm">Update the details, then save a new version. No AI check required.</p></div><Button variant="outline" size="sm" onClick={() => edit()}>Edit agreement</Button></div>}
    <div ref={editor} className="scroll-mt-6">{editing && <VersionRevisionEditor draftId={draftId} versionNo={version.versionNo} finding={finding} onCreated={onCreated} onClose={() => { setEditing(false); reloadDraft(); }}/>}</div>
    {!editing && <p className="mt-5 text-sm leading-6">Read the document below, then <a className="app-link font-semibold" href={`#next-step-${version.versionNo}`}>choose your next step ↓</a>.</p>}
    <DocumentPreview version={version}/>
    {!editing ? <section id={`next-step-${version.versionNo}`} className="mt-6 scroll-mt-6 overflow-hidden rounded-2xl border border-[#b8cbb0] dark:border-[#526a4d]" aria-label="Next steps for this agreement">
      <div className="bg-[#eef4e8] p-5 sm:p-6 dark:bg-[#293b2b]">
        <div className="flex items-start gap-3"><ShieldCheck size={23} className="mt-1 shrink-0"/><div><p className="text-[10px] font-semibold uppercase tracking-widest opacity-65">Next · Expert review</p><h3 className="mt-1 text-lg font-semibold">Happy with the document? Get a second pair of eyes.</h3><p className="mt-2 max-w-2xl text-sm leading-6 opacity-80">Ask a verified expert to review version {version.versionNo} before you download and share it. AI checks do not replace a human review.</p></div></div>
        {draftLoading ? <div className="mt-4"><LoadingState label="Checking your latest draft…"/></div> : draftError ? <div className="mt-4"><ErrorState message={draftError} onRetry={reloadDraft}/></div> : draft?.status === 'in_progress' ? <div className="mt-4"><h4 className="font-semibold">Your latest edits need a new version</h4><p className="my-3 text-sm leading-6">Version {version.versionNo} does not include changes saved to your working draft. Create an updated version before sending it to an expert.</p><Button onClick={() => edit()}>Create updated version <ArrowRight size={15}/></Button></div> : latestVersionNo > version.versionNo ? <div className="mt-4"><p className="mb-3 text-sm">A newer version is available. Open version {latestVersionNo} to request expert review of your latest changes.</p><Button onClick={onViewLatest}>Open latest version <ArrowRight size={15}/></Button></div> : <>
          <ol className="my-5 grid gap-3 text-xs leading-5 sm:grid-cols-3">{['Choose an expert and describe what you want checked.', 'Send the request. Editing pauses while the review is active.', 'Read their feedback, make any needed changes, then download.'].map((step, index) => <li key={step} className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#dce7d5] text-[10px] font-semibold dark:bg-[#40583b]">{index + 1}</span>{step}</li>)}</ol>
          <Button as={Link} to={`/drafts/${draftId}/request-review?version=${version.versionNo}`}>Request expert review <ArrowRight size={15}/></Button><p className="mt-3 text-xs opacity-70">You’ll choose who reviews it on the next page. Nothing is sent until you submit the request.</p>
        </>}
      </div>
      <details className="border-t border-[#d5e0cd] p-5 text-sm dark:border-[#43543e] sm:px-6"><summary className="cursor-pointer font-medium">Prefer to download without expert review?</summary><p className="my-3 max-w-2xl text-xs leading-5 opacity-75">Expert review is optional. Downloading does not mean this agreement has been checked or approved by an expert. Confirm the details and terms with the other party before signing.</p><ChecklistDownload className="app-link inline-flex min-h-10 items-center gap-2 text-sm font-semibold" href={`${API}/drafts/${draftId}/download/${version.versionNo}/pdf`} filename={`agreement-version-${version.versionNo}.pdf`}><Download size={15}/>Download version {version.versionNo} (PDF)</ChecklistDownload></details>
    </section> : <p className="mt-5 rounded-xl bg-[#f2f4ed] p-4 text-sm dark:bg-[#263329]">Finish editing above to choose your next step: request expert review or download your saved agreement.</p>}
  </div>;
}
