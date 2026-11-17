import "dotenv/config";
import { GoogleGenAI } from "@google/genai";

export const geminiModel = process.env.GEMINI_MODEL || "gemini-2.5-flash";
export const geminiEnabled = process.env.GEMINI_GENERIC_EXPLANATIONS_ENABLED === "true";

export const geminiClient = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { timeout: 15_000 },
  })
  : null;

// Local AI (Ollama) Configuration
export const aiProvider = process.env.AI_PROVIDER || (process.env.GEMINI_API_KEY ? "gemini" : "ollama");
export const ollamaBaseUrl = process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434";
export const ollamaModel = process.env.OLLAMA_MODEL || "llama3.2:3b";

/**
 * Execute an inference call against local Ollama.
 * @param {object} options
 * @param {Array<{role: string, content: string}>} options.messages
 * @param {'json'|'text'} [options.format='json']
 * @param {number} [options.temperature=0.1]
 * @param {number} [options.timeout=30000]
 * @returns {Promise<any>}
 */
export async function callOllamaChat({
  messages,
  format = "json",
  temperature = 0.1,
  timeout = 30_000,
  baseUrl = ollamaBaseUrl,
  model = ollamaModel,
}) {
  const url = `${baseUrl}/api/chat`;
  const body = {
    model,
    messages,
    stream: false,
    format: format === "json" ? "json" : undefined,
    options: {
      temperature,
    },
  };

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Ollama error HTTP ${response.status}: ${errText}`);
  }

  const data = await response.json();
  const content = data?.message?.content || "";
  return format === "json" ? JSON.parse(content) : content;
}

