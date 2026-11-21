// Open editable drafts at Details and saved agreements at their versions/exports.
const savedStatuses=new Set(['generated','exported','review_pending','under_review','changes_requested','reviewed','finalized','archived']);
export function documentWorkflowPath(document){
  const id=encodeURIComponent(document.id||document.draftId);
  return `/drafts/${id}/${savedStatuses.has(String(document.status||'').toLowerCase())?'documents':'fill'}`;
}

export const agreementSteps=[['fill','Details'],['review','Review'],['preview','Preview'],['documents','Export']];
export function agreementWorkflowRoute(pathname){
  const match=pathname.match(/^\/(?:drafts|documents)\/([^/]+)\/(fill|intake|questions|edit|review|preview|documents|versions)\/?$/);
  if(!match)return null;
  const aliases={intake:'fill',questions:'fill',edit:'fill',versions:'documents'};
  const step=aliases[match[2]]||match[2];
  return {id:match[1],step,index:agreementSteps.findIndex(([path])=>path===step)};
}
