import { intakeOutputSchema } from '../schemas/intakeSchema.js';
import { coerceSuggestion, intakeSemantics } from './scopeGuard.js';
import { AiGatewayError } from '../gateway/errors.js';
import { matchesSavedAnswer } from './intakeChanges.js';

const booleanValue = value => value === true || value === 'true' || value === 'yes' ? true : value === false || value === 'false' || value === 'no' ? false : value;
const monthNames = ['january','february','march','april','may','june','july','august','september','october','november','december'];
function datesIn(text) {
  const dates = text.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
  const add = (day, month, year) => { const value = `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`; if (!Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value) dates.push(value); };
  for (const match of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) add(match[1],match[2],match[3]);
  for (const match of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)\s+(\d{4})\b/gi)) {
    const month = monthNames.findIndex(name => name === match[2].toLowerCase() || name.slice(0,3) === match[2].toLowerCase());
    if (month >= 0) add(match[1],month+1,match[3]);
  }
  return dates;
}
function supportsValue(field, suggestion) {
  const { value, evidence } = suggestion;
  if (['number','amount'].includes(field.dataType)) return (evidence.match(/[+-]?\d[\d,]*(?:\.\d+)?/g)||[]).some(n => Number(n.replaceAll(',','')) === Number(value));
  if (field.dataType === 'date') return datesIn(evidence).includes(value);
  if (field.dataType === 'boolean') {
    const negative = /\b(?:no|false|exclude|without|do not|don't|not include)\b/i.test(evidence);
    const positive = /\b(?:yes|true|include|agreed)\b/i.test(evidence);
    return value === false ? negative : value === true && positive && !negative;
  }
  return typeof value === 'string' && exactValueQuote(value.toLowerCase(), evidence.toLowerCase(), 1) !== null;
}
function exactValueQuote(value, conversation, minimumLength = 2) {
  if (typeof value !== 'string' || value.length < minimumLength) return null;
  let start = conversation.indexOf(value);
  while (start !== -1) {
    const before = conversation[start - 1] || '', after = conversation[start + value.length] || '';
    if (!/[\p{L}\p{N}]/u.test(before) && !/[\p{L}\p{N}]/u.test(after)) return value;
    start = conversation.indexOf(value, start + 1);
  }
  return null;
}

/** A bad proposal must not invalidate independently supported proposals. */
export function normalizeIntakeOutput(output, fields, conversation, latestMessage = conversation, savedAnswers = []) {
  const parsed = intakeOutputSchema.safeParse(output);
  if (!parsed.success) return output; // Malformed or extra top-level data still fails closed.
  const accepted = [], seen = new Set(); let grounded = 0;
  for (const proposed of parsed.data.fieldSuggestions) {
    const field = fields.find(f => f.fieldKey === proposed.fieldKey);
    if (!field || seen.has(field.fieldKey)) continue;
    const suggestion = { ...proposed };
    if (field.dataType === 'boolean' && typeof suggestion.value === 'string') suggestion.value = booleanValue(suggestion.value.trim().toLowerCase());
    if (field.dataType === 'date' && typeof suggestion.value === 'string') {
      const dates = datesIn(suggestion.value);
      if (dates.length === 1) suggestion.value = dates[0];
    }
    if (!conversation.includes(suggestion.evidence)) {
      // Recover a source quote only for an exact, whole proposed text value that
      // actually occurs in the user's text. Never manufacture or paraphrase it.
      if (['number', 'amount', 'date', 'boolean'].includes(field.dataType)) continue;
      const quote = exactValueQuote(suggestion.value, conversation);
      if (!quote) continue;
      suggestion.evidence = quote;
    }
    try { coerceSuggestion(field, suggestion.value); } catch { continue; }
    if (!supportsValue(field, suggestion)) continue;
    if (!intakeSemantics({ fieldSuggestions: [suggestion], missingFieldKeys: [] }, fields, conversation)) continue;
    grounded++;
    if (matchesSavedAnswer(field, suggestion.value, savedAnswers.find(answer => answer.fieldId === field.fieldId))) continue;
    if (!latestMessage.includes(suggestion.evidence)) {
      // Historical facts provide context, but do not authorize another proposal.
      // A text quote may be shortened to the exact value supplied again now.
      if (['number', 'amount', 'date', 'boolean'].includes(field.dataType)) continue;
      const quote = exactValueQuote(suggestion.value, latestMessage);
      if (!quote) continue;
      suggestion.evidence = quote;
    }
    seen.add(field.fieldKey); accepted.push(suggestion);
  }
  if (parsed.data.fieldSuggestions.length && !grounded) throw new AiGatewayError('invalid_provider_response');
  return { ...parsed.data, fieldSuggestions: accepted, missingFieldKeys: parsed.data.missingFieldKeys.filter(key => fields.some(f => f.fieldKey === key)) };
}

/** Trim oldest complete user turns instead of overflowing the model budget. */
export function boundedIntakeHistory(history, input, config) {
  let remaining = config.maxInputChars - JSON.stringify(input).length;
  if (remaining < 0) throw new AiGatewayError('input_too_large');
  const selected = [];
  for (const turn of [...history].reverse()) {
    if (turn.role !== 'user') continue;
    if (selected.length >= config.maxHistoryMessages || turn.content.length > remaining) break;
    selected.unshift(turn); remaining -= turn.content.length;
  }
  return selected;
}
