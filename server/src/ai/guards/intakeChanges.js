import {coerceSuggestion} from './scopeGuard.js';
import {isAnswerTrusted} from '../../services/answerProvenance.js';

// Compare typed values without discarding intentional case or wording changes.
// Unconfirmed legacy AI values still need a valid confirmation receipt.
export function matchesSavedAnswer(field, value, answer) {
  if (!field || !answer || !isAnswerTrusted(answer)) return false;
  try {
    return coerceSuggestion(field, value).trim() === coerceSuggestion(field, answer.value).trim();
  } catch { return false; }
}
