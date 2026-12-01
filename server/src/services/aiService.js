// Compatibility facade; all inference goes through the bounded AI subsystem.
export { explainReviewedClauses, explainQuestionnaireFields, explainSingleClause } from '../ai/services/explanationService.js';
export { intakeChat } from '../ai/services/intakeService.js';
