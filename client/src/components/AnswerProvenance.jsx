export default function AnswerProvenance({answer,edited=false,isDefault=false}) {
  const label=edited?'Edited manually — not saved':answer?.source==='USER_CONFIRMED_AI'?'AI value confirmed':answer?.source==='AI_SUGGESTED'?'AI value needs confirmation':answer?.source==='IMPORT'?'Imported answer':answer?answer.confirmedAt?'Entered manually':'Previously saved answer':isDefault?'Template default':null;
  if(!label)return null;
  return <p className="mt-1 text-[11px] text-[#747c73] dark:text-[#adb6ab]" title={answer?.confirmedAt?`Confirmed ${new Date(answer.confirmedAt).toLocaleString()}`:undefined}>{label}</p>;
}
