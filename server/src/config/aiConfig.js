// Server-owned AI configuration and audited gateway. No feature may call a provider directly.
export { modelConfig } from '../ai/config/modelConfig.js';
export { runStructured, aiHealth } from '../ai/gateway/modelGateway.js';
