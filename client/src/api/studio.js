import { call } from './client';
// Privileged authoring never falls back to demo/localStorage adapters.
export async function studioCall(path, method = 'GET', body) {
  return call(`/admin${path}`, { method, body });
}
export async function reviewCall(path, method = 'GET', body) {
  return call(`/legal-review${path}`, { method, body });
}
export function configFromTemplate(t) {
  return {
    revision:t.revision,title:t.title || t.documentType.typeName,description:t.description || '',languageCode:t.languageCode || 'en',changeSummary:t.changeSummary || '',
    jurisdictions:t.states.map(s=>s.stateCode),
    fields:t.fields.map(f=>({fieldKey:f.fieldKey,dataType:f.dataType,isRequired:f.isRequired,displayOrder:f.displayOrder,
      label:f.labels.find(l=>l.languageCode===t.languageCode)?.labelPlain || f.fieldKey,helpText:f.labels.find(l=>l.languageCode===t.languageCode)?.helpText || '',
      translations:f.labels.filter(l=>l.languageCode!==t.languageCode).map(({languageCode,labelPlain,helpText})=>({languageCode,labelPlain,helpText})),
      placeholder:f.placeholder || '',defaultValue:f.defaultValue,options:f.options.map(({value,label,displayOrder})=>({value,label,displayOrder})),
    })),clauses:t.clauses.map(({clauseId,clauseVersionId,position,isOptional})=>({clauseId,clauseVersionId,position,isOptional})),rules:(t.rules||[]).map(({name,effect,conditionJson,targetClauseId,message,priority,enabled})=>({name,effect,conditionJson,targetClauseId,message,priority,enabled})),
  };
}
