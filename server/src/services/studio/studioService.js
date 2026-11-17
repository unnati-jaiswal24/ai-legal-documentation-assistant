import { prisma } from '../../lib/db.js';
import { hashSnapshot } from '../agreementSnapshot.js';
import { snapshotLegalSource } from '../legalSourceSnapshot.js';
import { createClauseDraftVersion } from '../clauseVersionService.js';
import { validateTemplate, templatePreviewData } from '../templateValidationService.js';
import { assembleAgreementData } from '../templateEngine.js';
import { validateDraftData } from '../validationService.js';
import * as schemas from './schemas.js';
import { validateTemplateRules } from '../templateRuleEngine.js';

export class StudioError extends Error {
  constructor(message, status = 409, code = 'studio_conflict', details) { super(message); Object.assign(this, { status, code, details }); }
}
export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) throw new StudioError('Check the supplied fields.', 400, 'invalid_input', result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
  return result.data;
}
export function legalPolicy() {
  return { enabled: process.env.LEGAL_REVIEW_ROLE === 'EXPERT', role: 'EXPERT', id: 'verified-expert-v1' };
}
export const templateInclude = {
  documentType: true, states: true, rules: { orderBy: [{ priority: 'desc' }, { name: 'asc' }] },
  fields: { orderBy: { displayOrder: 'asc' }, include: { labels: true, options: { orderBy: { displayOrder: 'asc' } } } },
  clauses: { orderBy: { position: 'asc' }, include: { clause: true, clauseVersion: { include: { texts: true, sources: true } } } },
  reviews: { orderBy: { reviewedAt: 'desc' }, include: { expert: { include: { user: { select: { fullName: true } } } } } },
};
export async function getTemplate(id, db = prisma) {
  const template = await db.template.findUnique({ where: { templateId: id }, include: templateInclude });
  if (!template) throw new StudioError('Template not found.', 404, 'not_found');
  return template;
}
export function templateConfigOf(t) {
  return {
    title: t.title || t.documentType.typeName, description: t.description, languageCode: t.languageCode, changeSummary: t.changeSummary,
    jurisdictions: t.states.map((s) => s.stateCode).sort(),
    fields: t.fields.map((f) => ({ fieldKey: f.fieldKey, dataType: f.dataType, isRequired: f.isRequired, displayOrder: f.displayOrder,
      label: f.labels.find((l) => l.languageCode === t.languageCode)?.labelPlain || f.fieldKey,
      helpText: f.labels.find((l) => l.languageCode === t.languageCode)?.helpText || '', placeholder: f.placeholder, defaultValue: f.defaultValue,
      options: f.options.map(({ value, label, displayOrder }) => ({ value, label, displayOrder })),
      translations: f.labels.filter((l) => l.languageCode !== t.languageCode).sort((a,b) => a.languageCode.localeCompare(b.languageCode)).map(({ languageCode, labelPlain, helpText }) => ({ languageCode, labelPlain, helpText })),
    })),
    clauses: t.clauses.map(({ clauseId, clauseVersionId, position, isOptional }) => ({ clauseId, clauseVersionId, position, isOptional })), rules: (t.rules || []).map(({ name, effect, conditionJson, targetClauseId, message, priority, enabled }) => ({ name, effect, conditionJson, targetClauseId, message, priority, enabled })),
  };
}
export const templateHash = (t) => hashSnapshot({ templateId: t.templateId, versionNo: t.versionNo, documentTypeId: t.documentTypeId, ...templateConfigOf(t) });
export const clauseHash = (v) => hashSnapshot({ clauseId: v.clauseId, versionNo: v.versionNo,
  texts: [...v.texts].sort((a,b) => a.languageCode.localeCompare(b.languageCode)).map(({ languageCode, title, legalText, plainText }) => ({ languageCode, title, legalText, plainText })),
  sources: [...v.sources].sort((a,b) => a.sectionId-b.sectionId).map(({ sectionId, note, sourceSnapshot }) => ({ sectionId, note, sourceSnapshot })),
});
async function transaction(db, fn) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try { return await db.$transaction(fn, { isolationLevel: 'Serializable', timeout: 15000 }); }
    catch (e) { if (e.code !== 'P2034' || attempt === 2) throw e; }
  }
}
async function event(tx, userId, action, entityType, entityId) {
  await tx.auditLog.create({ data: { userId, action, entityType, entityId: String(entityId) } });
}
async function lockTemplate(tx, id) {
  const t = await getTemplate(id, tx);
  await tx.template.update({ where: { templateId: id }, data: { revision: t.revision } });
  return t;
}
function editable(t) { if (t.status !== 'DRAFT') throw new StudioError('This template is immutable. Create a new draft version.'); }
function valid(t) {
  const result = validateTemplate(t);
  if (!result.valid) throw new StudioError('Template validation failed.', 422, 'validation_failed', result.errors);
  return result;
}
async function assertReferences(tx, config) {
  const ruleErrors = validateTemplateRules(config);
  if (ruleErrors.length) throw new StudioError('Invalid template rules.', 400, 'invalid_template_rules', ruleErrors);
  if (!(await tx.language.findUnique({ where: { languageCode: config.languageCode } }))) throw new StudioError('Unknown template language.', 400);
  const states = await tx.state.count({ where: { stateCode: { in: config.jurisdictions } } });
  if (states !== config.jurisdictions.length) throw new StudioError('Unknown or duplicate jurisdictions.', 400);
  if (new Set(config.fields.map((f) => f.fieldKey)).size !== config.fields.length
    || new Set(config.fields.map((f) => f.displayOrder)).size !== config.fields.length
    || new Set(config.clauses.map((c) => c.clauseId)).size !== config.clauses.length
    || new Set(config.clauses.map((c) => c.position)).size !== config.clauses.length) throw new StudioError('Field keys, field positions and clause positions must be unique.', 400);
  for (const f of config.fields) {
    if (new Set(f.translations.map((l) => l.languageCode)).size !== f.translations.length || f.translations.some((l) => l.languageCode === config.languageCode)) throw new StudioError("Duplicate field translation language.", 400);
    if (new Set(f.options.map((o) => o.value)).size !== f.options.length || new Set(f.options.map((o) => o.displayOrder)).size !== f.options.length) throw new StudioError('Option values and positions must be unique.', 400);
  }
  for (const c of config.clauses) {
    const version = await tx.clauseVersion.findFirst({ where: { clauseVersionId: c.clauseVersionId, clauseId: c.clauseId, status: 'APPROVED' } });
    if (!version) throw new StudioError('Choose an approved version belonging to the selected clause.', 400);
  }
}
async function writeConfig(tx, id, config) {
  await assertReferences(tx, config);
  await tx.templateRule.deleteMany({ where: { templateId: id } });
  await tx.templateClause.deleteMany({ where: { templateId: id } });
  await tx.templateState.deleteMany({ where: { templateId: id } });
  await tx.templateField.deleteMany({ where: { templateId: id } });
  await tx.template.update({ where: { templateId: id }, data: {
    title: config.title, description: config.description, languageCode: config.languageCode, changeSummary: config.changeSummary,
    revision: { increment: 1 }, reviewStatus: 'NOT_SUBMITTED', submittedContentHash: null,
    states: { create: config.jurisdictions.map((stateCode) => ({ stateCode })) },
    clauses: { create: config.clauses },
    fields: { create: config.fields.map(({ label, helpText, options, translations, ...f }) => ({ ...f,
      labels: { create: [{ languageCode: config.languageCode, labelPlain: label, helpText }, ...translations] }, options: { create: options },
    })) },
  } });
  if (config.rules.length) await tx.templateRule.createMany({ data: config.rules.map(r => ({ ...r, templateId: id })) });
}
export async function saveTemplate(id, input, userId, db = prisma) {
  const { revision, ...config } = parse(schemas.templateConfig.extend({ revision: schemas.id }), input);
  return transaction(db, async (tx) => {
    const t = await lockTemplate(tx, id); editable(t);
    if (revision !== t.revision) throw new StudioError('This template changed. Reload before saving.', 409, 'stale_revision');
    if (await tx.draft.count({ where: { templateId: id } })) throw new StudioError('Existing drafts reference this template. Create a new version.');
    await writeConfig(tx, id, config);
    await event(tx, userId, 'TEMPLATE_UPDATED', 'Template', id);
    return getTemplate(id, tx);
  });
}
export async function createTemplate(documentTypeId, userId, db = prisma, config = null) {
  return transaction(db, async (tx) => {
    const type = await tx.documentType.findUnique({ where: { documentTypeId } });
    if (!type?.active) throw new StudioError('Choose an active document type.', 400);
    await tx.documentType.update({ where: { documentTypeId }, data: { active: type.active } });
    const latest = await tx.template.findFirst({ where: { documentTypeId }, orderBy: { versionNo: 'desc' } });
    const t = await tx.template.create({ data: { documentTypeId, versionNo: (latest?.versionNo || 0)+1, title: type.typeName, createdByUserId: userId } });
    if (config) await writeConfig(tx, t.templateId, config);
    await event(tx, userId, 'TEMPLATE_CREATED', 'Template', t.templateId);
    return getTemplate(t.templateId, tx);
  });
}
export async function cloneTemplate(id, targetTypeId, userId, db = prisma) {
  const source = await getTemplate(id, db);
  return createTemplate(targetTypeId || source.documentTypeId, userId, db, templateConfigOf(source));
}
export async function previewTemplate(t, input) {
  const { values, includedClauseIds } = parse(schemas.previewInput, input);
  const allowedKeys = new Set(t.fields.map((f) => f.fieldKey));
  if (Object.keys(values).some((k) => !allowedKeys.has(k)) || includedClauseIds.some((id) => !t.clauses.some((c) => c.clauseId===id))) throw new StudioError('Preview contains unknown field or clause IDs.', 400);
  const data = templatePreviewData(t, values, includedClauseIds);
  const assembled = assembleAgreementData(data, t.languageCode);
  return { ...assembled, validation: validateDraftData(data, assembled) };
}
async function expert(tx, userId, policy) {
  if (!policy.enabled) throw new StudioError('Legal-review policy is not configured.', 503, 'policy_disabled');
  const actor = await tx.user.findUnique({ where: { userId }, include: { userRoles: { include: { role: true } }, expert: true } });
  if (!actor?.userRoles.some(({ role }) => role.roleName === policy.role) || actor.expert?.verificationStatus !== 'VERIFIED') throw new StudioError('A verified EXPERT account is required.', 403, 'verified_expert_required');
  return actor.expert;
}
export async function submitTemplate(id, userId, db = prisma) {
  return transaction(db, async (tx) => {
    const t = await lockTemplate(tx, id); editable(t); valid(t);
    const hash = templateHash(t);
    await tx.template.update({ where: { templateId: id }, data: { reviewStatus: 'PENDING', submittedContentHash: hash } });
    await event(tx, userId, 'TEMPLATE_SUBMITTED', 'Template', id);
    return getTemplate(id, tx);
  });
}
export async function reviewTemplate(id, input, userId, db = prisma, policy = legalPolicy()) {
  const decision = parse(schemas.decision, input);
  return transaction(db, async (tx) => {
    const reviewer = await expert(tx, userId, policy);
    const t = await lockTemplate(tx, id); editable(t); valid(t);
    const hash = templateHash(t);
    if (t.reviewStatus !== 'PENDING' || t.submittedContentHash !== hash) throw new StudioError('Submit this exact template for review first.');
    await tx.templateReview.create({ data: { templateId: id, expertId: reviewer.expertId, ...decision, templateRevision: t.revision, contentHash: hash, policyId: policy.id } });
    await tx.template.update({ where: { templateId: id }, data: { reviewStatus: decision.outcome } });
    await event(tx, userId, 'TEMPLATE_REVIEWED', 'Template', id);
    return getTemplate(id, tx);
  });
}
export async function publishTemplate(id, userId, db = prisma, policy = legalPolicy()) {
  if (!policy.enabled) throw new StudioError('Legal-review policy is not configured.', 503, 'policy_disabled');
  return transaction(db, async (tx) => {
    const t = await lockTemplate(tx, id); editable(t); valid(t);
    const hash = templateHash(t);
    const approval = t.reviews.find((r) => r.outcome === 'APPROVED' && r.templateRevision === t.revision && r.contentHash === hash && r.policyId === policy.id);
    if (t.reviewStatus !== 'APPROVED' || t.submittedContentHash !== hash || !approval) throw new StudioError('Approval of this exact revision is required.', 409, 'approval_required');
    await expert(tx, approval.expert.userId, policy); // Recheck current verification/role at publication.
    await tx.template.update({ where: { templateId: id }, data: { status: 'APPROVED', publishedAt: new Date(), publishedByUserId: userId } });
    await event(tx, userId, 'TEMPLATE_PUBLISHED', 'Template', id);
    return getTemplate(id, tx);
  });
}
export async function archiveTemplate(id, userId, db = prisma) {
  return transaction(db, async (tx) => {
    const t = await lockTemplate(tx, id);
    if (t.status !== 'APPROVED') throw new StudioError('Only published templates can be archived.');
    await tx.template.update({ where: { templateId: id }, data: { status: 'ARCHIVED' } });
    await event(tx, userId, 'TEMPLATE_ARCHIVED', 'Template', id);
    return getTemplate(id, tx);
  });
}
export function exportTemplate(t) {
  const { clauses: _clauses, rules, ...config } = templateConfigOf(t);
  config.rules = rules.map(({ targetClauseId, ...r }) => ({ ...r, targetClauseCode: targetClauseId == null ? null : t.clauses.find(c => c.clauseId === targetClauseId).clause.clauseCode }));
  return { schemaVersion: 1, documentType: { code: t.documentType.code }, template: config,
    clauses: t.clauses.map((c) => ({ clauseCode: c.clause.clauseCode, clauseVersion: c.clauseVersion.versionNo, position: c.position, optional: c.isOptional })),
  };
}
export async function importTemplate(input, userId, db = prisma) {
  const data = parse(schemas.importSchema, input);
  const type = await db.documentType.findUnique({ where: { code: data.documentType.code } });
  if (!type) throw new StudioError('Create the referenced document type first.', 400);
  const clauses = [];
  for (const c of data.clauses) {
    const v = await db.clauseVersion.findFirst({ where: { clause: { clauseCode: c.clauseCode }, versionNo: c.clauseVersion, status: 'APPROVED' } });
    if (!v) throw new StudioError(`Approved clause version unavailable: ${c.clauseCode}`, 400);
    clauses.push({ clauseId: v.clauseId, clauseVersionId: v.clauseVersionId, position: c.position, isOptional: c.optional });
  }
  const rules = data.template.rules.map(({ targetClauseCode, ...r }) => {
    const target = targetClauseCode == null ? null : data.clauses.findIndex(c => c.clauseCode === targetClauseCode);
    if (target === -1) throw new StudioError(`Unknown rule clause code: ${targetClauseCode}`, 400);
    return { ...r, targetClauseId: target == null ? null : clauses[target].clauseId };
  });
  return createTemplate(type.documentTypeId, userId, db, { ...data.template, clauses, rules });
}
export async function getClause(id, db = prisma) {
  const c = await db.clause.findUnique({ where: { clauseId: id }, include: { versions: { orderBy: { versionNo: 'desc' }, include: { texts: true, sources: true, reviews: { include: { expert: { include: { user: { select: { fullName: true } } } } } } } }, templateLinks: { include: { template: true } } } });
  if (!c) throw new StudioError('Clause not found.', 404);
  return c;
}
export async function createClause(input, userId, db = prisma) {
  const data = parse(schemas.clauseInput, input);
  return transaction(db, async (tx) => {
    if (new Set(data.texts.map((t) => t.languageCode)).size!==data.texts.length || new Set(data.sources.map((s) => s.sectionId)).size!==data.sources.length) throw new StudioError('Duplicate languages or sources.',400);
    const sources = await tx.actSection.findMany({ where: { sectionId: { in: data.sources.map((s) => s.sectionId) } }, include: { act: true } });
    if (sources.length!==data.sources.length) throw new StudioError('Unknown legal source.',400);
    const clause = await tx.clause.create({ data: { clauseCode: data.clauseCode, versions: { create: [{ versionNo: 1, createdByUserId: userId, changeSummary: data.changeSummary,
      texts: { create: data.texts }, sources: { create: data.sources.map((s) => ({ sectionId: s.sectionId, note: s.note ?? null, sourceSnapshot: snapshotLegalSource(sources.find((a) => a.sectionId===s.sectionId)) })) },
    }] } } });
    await event(tx, userId, 'CLAUSE_CREATED', 'Clause', clause.clauseId);
    return getClause(clause.clauseId, tx);
  });
}
export async function reviseClause(id, input, userId, db = prisma) {
  const data = parse(schemas.clauseInput.omit({ clauseCode: true }).extend({ fromVersionId: schemas.id }), input);
  await createClauseDraftVersion({ ...data, clauseId: id, createdByUserId: userId }, { db });
  return getClause(id, db);
}
async function loadClauseVersion(tx, id) {
  const v = await tx.clauseVersion.findUnique({ where: { clauseVersionId: id }, include: { texts: true, sources: true, clause: true } });
  if (!v) throw new StudioError('Clause version not found.',404);
  if (v.status !== 'DRAFT') throw new StudioError('This clause version is immutable. Create a new draft version.');
  await tx.clauseVersion.update({ where: { clauseVersionId: id }, data: { changeSummary: v.changeSummary } });
  if (!v.texts.length || !v.sources.length || v.texts.some((t) => !t.title.trim() || !t.legalText.trim())) throw new StudioError('Clause text and legal sources are required for review.',422);
  return v;
}
export async function submitClauseVersion(id, userId, db = prisma) {
  return transaction(db, async (tx) => {
    const v = await loadClauseVersion(tx,id);
    await tx.clauseVersion.update({ where: { clauseVersionId: id }, data: { reviewStatus: 'PENDING', submittedContentHash: clauseHash(v) } });
    await event(tx,userId,'CLAUSE_SUBMITTED','ClauseVersion',id);
    return getClause(v.clauseId,tx);
  });
}
export async function reviewClauseVersion(id, input, userId, db = prisma, policy = legalPolicy()) {
  const decision = parse(schemas.decision,input);
  return transaction(db, async (tx) => {
    const reviewer = await expert(tx,userId,policy);
    const v = await loadClauseVersion(tx,id), hash = clauseHash(v);
    if (v.reviewStatus!=='PENDING' || v.submittedContentHash!==hash) throw new StudioError('Submit this exact clause version for review first.');
    await tx.clauseVersionReview.create({ data: { clauseVersionId:id, expertId:reviewer.expertId, ...decision, contentHash:hash, policyId:policy.id } });
    await tx.clauseVersion.update({ where:{clauseVersionId:id}, data: { reviewStatus:decision.outcome, ...(decision.outcome==='APPROVED' ? { status:'APPROVED', approvedByUserId:userId, approvedAt:new Date() } : {}) } });
    await event(tx,userId,'CLAUSE_REVIEWED','ClauseVersion',id);
    return getClause(v.clauseId,tx);
  });
}

export function compareTemplateConfigs(before, after) {
 const changes=[];
 function walk(a,b,path) {
  if (JSON.stringify(a)===JSON.stringify(b)) return;
  if(a && b && typeof a==='object' && typeof b==='object' && !Array.isArray(a) && !Array.isArray(b)) {
   for(const k of new Set([...Object.keys(a),...Object.keys(b)])) walk(a[k],b[k],path?`${path}.${k}`:k);
  } else changes.push({path,before:a??null,after:b??null});
 }
 const keyed=t=>{const c=templateConfigOf(t);return {...c,fields:Object.fromEntries(c.fields.map(f=>[f.fieldKey,f])),clauses:Object.fromEntries(t.clauses.map(l=>[l.clause.clauseCode,{version:l.clauseVersion.versionNo,position:l.position,isOptional:l.isOptional}]))};};
 walk(keyed(before),keyed(after),'');return changes;
}
