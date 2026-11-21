// Open editable drafts at Details and saved agreements at their versions/exports.
const savedStatuses=new Set(['generated','exported','review_pending','under_review','changes_requested','reviewed','finalized','archived']);
export function documentWorkflowPath(document){
  const id=encodeURIComponent(document.id||document.draftId);
  return `/drafts/${id}/${savedStatuses.has(String(document.status||'').toLowerCase())?'documents':'fill'}`;
}
