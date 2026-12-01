// Fixture tests must not inherit a developer's cloud provider or consume API quota.
// Groq tests select Groq explicitly and inject a synthetic transport.
process.env.AI_PROVIDER = 'ollama';
