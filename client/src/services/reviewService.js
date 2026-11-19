import { api } from '../api/client.js';
export const listReviewRequests=()=>api.reviewRequests();
export async function listReviews(){return (await api.reviewRequests()).filter(r=>r.review).map(r=>r.review);}
export async function updateReviewRequest(id,status){if(!['accepted','rejected'].includes(status))throw new Error('Complete the review with a summary in the review workspace.');return api.updateReviewRequest(id,{status});}
export async function createReviewRequest({documentId,draftId,versionNo,reviewerId=null,description,requestedCompletionAt}){
 if(!versionNo)throw new Error('Select a saved version from Generated versions to request a review. Only verified experts can be selected as reviewers.');
 return api.createReviewRequest({draftId:draftId||documentId,versionNo,reviewerId,description,...(requestedCompletionAt?{requestedCompletionAt}:{})});
}
