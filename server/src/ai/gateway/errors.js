export class AiGatewayError extends Error {
  constructor(code) { super('AI assistance is unavailable.'); this.code = code; }
}
export function safeErrorCode(error) {
  if (error instanceof AiGatewayError) return error.code;
  const status = Number(error?.status || error?.statusCode);
  const message = String(error?.message || '').toLowerCase();
  if (status === 429 || message.includes('quota') || message.includes('rate limit')) return 'quota_exceeded';
  if (status === 408 || error?.name === 'TimeoutError' || message.includes('timed out') || message.includes('timeout')) return 'timeout';
  if (status === 401 || status === 403) return 'provider_rejected';
  if (status >= 500) return 'provider_unavailable';
  return 'provider_error';
}
