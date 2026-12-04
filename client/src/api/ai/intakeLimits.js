// Leave space in the server's 12,000-character budget for template metadata.
// The textarea accepts longer pastes without truncating them; sending is bounded.
export const MAX_MESSAGE_LENGTH = 8000;
export function intakeHistory(messages, retry = false, message = '') {
  const turns = messages.filter(message => message.role === 'user');
  let remaining = Math.max(0, 10000 - message.length);
  const history = [];
  for (const { role, content } of (retry ? turns.slice(0, -1) : turns).slice(-8).reverse()) {
    if (content.length > remaining) break;
    history.unshift({ role, content }); remaining -= content.length;
  }
  return history;
}
