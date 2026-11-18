export default function GroundedExplanation({explanation}) {
 return <div className="space-y-4 text-xs leading-6">
  <p>{explanation.summary||explanation.explanation||explanation.plain_explanation}</p>
  {explanation.basis==='clause_only'&&<p className="rounded-lg bg-[#faf5e8] p-3">No reviewed legal-source excerpt is available. This explanation is based only on the approved clause wording.</p>}
  {explanation.practicalEffect&&<section><h4 className="font-semibold">Practical effect</h4><p>{explanation.practicalEffect}</p></section>}
  {(explanation.thingsToCheck||explanation.keyTakeaways||explanation.key_considerations)?.length>0&&<section><h4 className="font-semibold">Things to check</h4><ul className="list-inside list-disc">{(explanation.thingsToCheck||explanation.keyTakeaways||explanation.key_considerations).map((s,i)=><li key={i}>{s}</li>)}</ul></section>}
  {explanation.sources?.length>0&&<section><h4 className="font-semibold">Sources cited for this explanation</h4>{explanation.sources.map(s=><details className="mt-2 rounded-lg border border-[#dfe3da] p-3" key={s.sourceId}><summary>{s.citation.title||`${s.citation.actName} (${s.citation.actYear}), ${s.citation.sectionNo}`}</summary><p className="mt-2 whitespace-pre-wrap">{s.content}</p></details>)}</section>}
  <p className="text-[11px]">This explains reviewed template wording, including unfilled placeholders. It does not assess your custom edits or determine legal validity.</p>
 </div>;
}
