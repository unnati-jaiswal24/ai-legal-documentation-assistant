/** Pure checks shared by rule inputs, previews and generation. Legacy manual rows have no receipt. */
export function isAnswerTrusted(row) {
  if(row.source===undefined||row.source==='USER'||row.source==='IMPORT')return true;
  if(row.source!=='USER_CONFIRMED_AI')return false;
  const s=row.suggestion;
  return Boolean(row.confirmedAt&&row.suggestionId&&s&&s.suggestionId===row.suggestionId&&s.status==='CONFIRMED'&&s.value===row.value&&s.fieldId===row.fieldId&&s.draftId===row.draftId&&new Date(s.decidedAt).getTime()===new Date(row.confirmedAt).getTime()&&s.baseAnswerRevision+1===row.revision);
}
export function fieldProvenance(draft,answers) {
  return Object.fromEntries(Object.keys(answers).map(key=>{
    const row=draft.fieldValues.find(v=>(v.field||draft.template.fields.find(f=>f.fieldId===v.fieldId))?.fieldKey===key);
    return [key,row?{source:row.source||'USER',confirmedAt:row.confirmedAt?new Date(row.confirmedAt).toISOString():null,suggestionId:row.suggestionId||null,aiRunId:row.suggestion?.aiRunId||null}:{source:'TEMPLATE_DEFAULT',confirmedAt:null,suggestionId:null,aiRunId:null}];
  }));
}
