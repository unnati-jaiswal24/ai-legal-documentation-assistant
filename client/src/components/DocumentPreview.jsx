// Render the persisted agreement, never the current editable draft or HTML from AI.
function inline(text = '') {
  return text.split(/(\*\*[^*]+\*\*|__[^_]+__)/g).map((part, i) =>
    /^(\*\*|__)/.test(part) ? <strong key={i}>{part.slice(2, -2)}</strong> : part);
}
function Paragraphs({ text = '' }) {
  return text.split(/\n\s*\n/).filter(Boolean).map((paragraph, i) =>
    <p key={i} className="mt-3 whitespace-pre-line break-words leading-7">{inline(paragraph.replace(/^#{1,6}\s+/gm, ''))}</p>);
}
export default function DocumentPreview({ version }) {
  const snapshot = version.contentJson;
  return <section className="mt-7" aria-label="Document preview">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Your document</h3><span className="text-xs opacity-70">Saved version {version.versionNo} · Read-only</span></div>
    <div className="rounded-xl bg-[#e7e9e3] p-2 sm:p-6 dark:bg-[#111713]">
      <article className="mx-auto max-w-[794px] min-h-[600px] border border-[#dedfd8] bg-[#fffefa] px-6 py-10 font-serif text-[14px] text-[#252b26] shadow-sm sm:px-12 sm:py-14" aria-label={`Agreement version ${version.versionNo}`}>
        <header className="border-b border-[#d7dcd2] pb-6 text-center"><p className="font-sans text-[10px] uppercase tracking-[.22em] text-[#667462]">Agreement · Version {version.versionNo}</p><h2 className="mt-3 text-2xl font-semibold sm:text-3xl">{snapshot?.template?.documentType || 'Service agreement'}</h2></header>
        {snapshot?.clauses?.length ? snapshot.clauses.map((clause, index) => <section key={clause.clauseId} className="mt-7"><h3 className="text-base font-semibold">{index + 1}. {clause.title}</h3><Paragraphs text={clause.legalText}/></section>) : <Paragraphs text={version.contentText}/>}
        {snapshot?.fields && <section className="mt-10 border-t border-[#d7dcd2] pt-6"><h3 className="text-base font-semibold">Signed and delivered</h3><div className="mt-5 grid gap-8 sm:grid-cols-2">{[['For the Client', snapshot.fields.client_name || '[CLIENT NAME]'], ['For the Freelancer', snapshot.fields.freelancer_name || '[FREELANCER NAME]']].map(([label, name]) => <div key={label} className="text-sm leading-7"><p className="font-semibold">{label}</p><p>Name: {name}</p><p className="mt-4">Signature: ____________________</p><p>Date: {snapshot.fields.effective_date || 'the Effective Date'}</p></div>)}</div></section>}
        <footer className="mt-12 border-t border-[#d7dcd2] pt-4 text-center font-sans text-[10px] text-[#667462]">SaralDocs · Saved agreement · Version {version.versionNo}</footer>
      </article>
    </div>
  </section>;
}
