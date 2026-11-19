import { useEffect, useRef, useState } from 'react';
import PreReviewPanel from './ai/PreReviewPanel';
import VersionRevisionEditor from './VersionRevisionEditor';
import DocumentPreview from './DocumentPreview';
import Button from './Button';
export default function SavedVersionWorkspace({ draftId, version, onCreated }) {
  const [editing, setEditing] = useState(false), [finding, setFinding] = useState(null);
  const editor = useRef(null);
  useEffect(() => { if (editing) editor.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [editing, finding]);
  function edit(selected) { setFinding(selected || null); setEditing(true); }
  return <div className="mt-5">
    <PreReviewPanel draftId={draftId} versionNo={version.versionNo} contentHash={version.contentHash} onEdit={edit}/>
    {!editing && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e0e4da] p-4 dark:border-[#39443a]"><div><p className="text-[10px] font-semibold uppercase tracking-widest opacity-60">Step 2 · Edit if needed</p><p className="mt-1 text-sm">Update the details, then save a new version. No AI check required.</p></div><Button variant="outline" size="sm" onClick={() => edit()}>Edit agreement</Button></div>}
    <div ref={editor} className="scroll-mt-6">{editing && <VersionRevisionEditor draftId={draftId} versionNo={version.versionNo} finding={finding} onCreated={onCreated} onClose={() => setEditing(false)}/>}</div>
    <DocumentPreview version={version}/>
  </div>;
}
