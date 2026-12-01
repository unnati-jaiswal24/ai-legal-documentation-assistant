const patterns = [
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
  /\b[A-Z]{5}\d{4}[A-Z]\b/gi,
  /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g,
  /(?:\+?91[\s-]?)?[6-9]\d{2}[\s-]?\d{3}[\s-]?\d{4}\b/g,
  /\b(?:bank\s*account|account\s*(?:number|no\.?))\s*[:#-]?\s*\d[\d -]{7,20}\d\b/gi,
];
export function redactPersonalData(text) {
  return patterns.reduce((value, pattern) => value.replace(pattern, '[REDACTED]'), String(text));
}
export const containsPersonalData = text => redactPersonalData(text) !== String(text);
export function scrubReportFields(fields) {
  let redactedFieldCount = 0;
  const safeFields = fields.map(({key,label,value}) => {
    const original = String(value);
    const safeValue = /(name|email|phone|mobile|address|pan|aadhaar|aadhar|account|identity)/i.test(key) ? '[REDACTED]' : redactPersonalData(original);
    if (safeValue !== original) redactedFieldCount++;
    const safeLabel = redactPersonalData(label);
    if (safeLabel !== label) redactedFieldCount++;
    return {key,label:safeLabel,value:safeValue};
  });
  return {safeFields,redactedFieldCount};
}
