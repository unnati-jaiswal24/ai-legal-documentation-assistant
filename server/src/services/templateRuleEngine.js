import { isAnswerTrusted } from './answerProvenance.js';
import { z } from 'zod';

export const effects = ['REQUIRE_CLAUSE', 'RECOMMEND_CLAUSE', 'EXCLUDE_CLAUSE', 'WARNING'];
export const operators = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'in', 'present', 'not_present', 'contains'];
const own = (o, k) => Object.hasOwn(o, k);
const scalar = (v) => typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v));
const present = (v) => v !== undefined && v !== null && String(v).trim() !== '';

/** Bounded declarative JSON only: no expressions, scripts or dynamic property access. */
export function conditionErrors(condition) {
  const errors = []; let nodes = 0;
  function visit(c, depth) {
    if (++nodes > 100 || depth > 6) { errors.push('Condition exceeds 100 nodes or 6 levels.'); return; }
    if (!c || typeof c !== 'object' || Array.isArray(c)) { errors.push('Condition must be an object.'); return; }
    const group = ['all', 'any', 'not'].find(k => own(c, k));
    if (group) {
      if (Object.keys(c).length !== 1) errors.push('A condition group must have exactly one key.');
      if (group === 'not') visit(c.not, depth + 1);
      else if (!Array.isArray(c[group]) || !c[group].length || c[group].length > 50) errors.push('Groups need 1–50 conditions.');
      else c[group].forEach(v => visit(v, depth + 1));
      return;
    }
    if (Object.keys(c).some(k => !['field', 'operator', 'value'].includes(k))) errors.push('Unknown condition property.');
    if (typeof c.field !== 'string' || !/^[a-z][a-z0-9_]{0,79}$/.test(c.field)) errors.push('Invalid condition field.');
    if (!operators.includes(c.operator)) errors.push('Unsupported condition operator.');
    if (['present', 'not_present'].includes(c.operator)) {
      if (own(c, 'value')) errors.push('Presence operators do not take a value.');
    } else if (c.operator === 'in') {
      if (!Array.isArray(c.value) || !c.value.length || c.value.length > 100 || !c.value.every(v => scalar(v) && (typeof v !== 'string' || v.length <= 5000))) errors.push('in needs 1–100 scalar values.');
    } else if (!scalar(c.value)) errors.push('A scalar comparison value is required.');
    if (typeof c.value === 'string' && c.value.length > 5000) errors.push('Comparison value is too long.');
  }
  visit(condition, 0); return errors;
}
export const conditionSchema = z.unknown().superRefine((c, ctx) => {
  for (const message of conditionErrors(c)) ctx.addIssue({ code: 'custom', message });
});
export const ruleSchema = z.object({
  name: z.string().trim().min(1).max(200), effect: z.enum(effects), conditionJson: conditionSchema,
  targetClauseId: z.number().int().positive().nullable().default(null), message: z.string().trim().min(1).max(2000),
  priority: z.number().int().min(0).max(10000).default(0), enabled: z.boolean().default(true),
}).strict();
function leaves(c) {
  if (c.all || c.any) return (c.all || c.any).flatMap(leaves);
  if (c.not) return leaves(c.not);
  return [c];
}
const validDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
function compatible(field, value) {
  if (['number', 'amount'].includes(field.dataType)) return typeof value === 'number' && Number.isFinite(value);
  if (field.dataType === 'boolean') return typeof value === 'boolean';
  if (field.dataType === 'date') return validDate(value);
  if (field.dataType === 'select') return typeof value === 'string' && (field.options || []).some(o => o.value === value);
  return typeof value === 'string';
}
export function validateTemplateRules(template) {
  const errors = [], names = new Set();
  if ((template.rules || []).length > 100) errors.push('At most 100 rules are supported.');
  for (const raw of template.rules || []) {
    // Persisted rules carry their own identity; identity is not authorable.
    const { ruleId: _id, templateId: _templateId, ...data } = raw;
    const parsed = ruleSchema.safeParse(data);
    if (!parsed.success) { errors.push(`Invalid rule ${raw.name || ''}: ${parsed.error.issues.map(i => i.message).join(' ')}`); continue; }
    const rule = parsed.data;
    if (names.has(rule.name)) errors.push(`Duplicate rule name: ${rule.name}`);
    names.add(rule.name);
    const target = template.clauses.find(c => c.clauseId === rule.targetClauseId);
    if (rule.effect === 'WARNING') { if (rule.targetClauseId !== null) errors.push(`Warning must not target a clause: ${rule.name}`); }
    else if (!target) errors.push(`Rule target must belong to this template: ${rule.name}`);
    if (rule.effect === 'EXCLUDE_CLAUSE' && target && !target.isOptional) errors.push(`Rules cannot exclude a mandatory clause: ${rule.name}`);
    for (const c of leaves(rule.conditionJson)) {
      const f = template.fields.find(f => f.fieldKey === c.field);
      if (!f) { errors.push(`Unknown rule field: ${c.field}`); continue; }
      if (['present', 'not_present'].includes(c.operator)) continue;
      if (['gt','gte','lt','lte'].includes(c.operator) && !['number','amount','date'].includes(f.dataType)) errors.push(`Ordered comparison needs a numeric or date field: ${c.field}`);
      if (c.operator === 'contains' && !['text','textarea'].includes(f.dataType)) errors.push(`contains needs a text field: ${c.field}`);
      if (!(c.operator === 'in' ? c.value : [c.value]).every(v => compatible(f, v))) errors.push(`Comparison value does not match field type/options: ${c.field}`);
    }
  }
  return errors;
}
export function draftAnswers(draft) {
  const answers = Object.fromEntries((draft.template.fields || []).filter(f => f.defaultValue != null).map(f => [f.fieldKey, f.defaultValue]));
  for (const fv of draft.fieldValues) {
    const field = fv.field || draft.template.fields.find(f => f.fieldId === fv.fieldId);
    if (field) { if(isAnswerTrusted(fv)) answers[field.fieldKey] = fv.value; else delete answers[field.fieldKey]; }
  }
  return answers;
}
function typedAnswer(f, value) {
  if (!present(value)) return undefined;
  if (f.dataType === 'boolean') return value === true || value === 'true' ? true : value === false || value === 'false' ? false : undefined;
  if (['number','amount'].includes(f.dataType)) return Number.isFinite(Number(value)) ? Number(value) : undefined;
  if (f.dataType === 'date') return validDate(value) ? value : undefined;
  return String(value);
}
function matches(c, answers, fields) {
  if (c.all) return c.all.every(v => matches(v, answers, fields));
  if (c.any) return c.any.some(v => matches(v, answers, fields));
  if (c.not) return !matches(c.not, answers, fields);
  const raw = own(answers, c.field) ? answers[c.field] : undefined;
  if (c.operator === 'present') return present(raw);
  if (c.operator === 'not_present') return !present(raw);
  const value = typedAnswer(fields.find(f => f.fieldKey === c.field), raw);
  // Missing/invalid answers never satisfy a comparison, including neq.
  if (value === undefined) return false;
  switch (c.operator) {
    case 'eq': return value === c.value;
    case 'neq': return value !== c.value;
    case 'gt': return value > c.value;
    case 'gte': return value >= c.value;
    case 'lt': return value < c.value;
    case 'lte': return value <= c.value;
    case 'in': return c.value.includes(value);
    case 'contains': return value.includes(c.value);
    default: return false;
  }
}
export function evaluateTemplateRules(template, answers) {
  const errors = validateTemplateRules(template);
  if (errors.length) throw Object.assign(new Error('Invalid template rules.'), { code: 'invalid_template_rules', details: errors });
  const matchedRules = [...(template.rules || [])].filter(r => r.enabled && matches(r.conditionJson, answers, template.fields))
    .sort((a,b) => b.priority - a.priority || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .map(({ name, effect, targetClauseId, message, priority }) => ({ name, effect, targetClauseId, message, priority }));
  const decisions = template.clauses.map(c => {
    const reasons = matchedRules.filter(r => r.targetClauseId === c.clauseId);
    const effect = !c.isOptional ? 'MANDATORY' : ['EXCLUDE_CLAUSE','REQUIRE_CLAUSE','RECOMMEND_CLAUSE'].find(e => reasons.some(r => r.effect === e)) || 'OPTIONAL';
    return { clauseId: c.clauseId, effect, reasons };
  });
  return { matchedRules, decisions };
}
