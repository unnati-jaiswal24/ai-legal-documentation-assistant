import { call } from './client';
export const experts=()=>call('/experts');
export const createConsultation=data=>call('/consultations',{method:'POST',body:data});
export const consultations=()=>call('/consultations');
export const replyToConsultation=(id,messageText,context={})=>call(`/consultations/${id}/messages`,{method:'POST',body:{messageText,...context}});
