const DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai";
// Flash-Lite with thinking disabled answers in a few seconds and has the most free-tier headroom.
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_FALLBACK_MODEL = "gemini-3.5-flash";
const DEFAULT_REASONING_EFFORT = "none";
const REQUEST_TIMEOUT_MS = 60_000;
const RETRY_DELAY_MS = 1_500;

export interface AiConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  fallbackModel: string | null;
  reasoningEffort: string | null;
}

export function aiConfigured(): boolean {
  return Boolean(Deno.env.get("AI_API_KEY") || Deno.env.get("GEMINI_API_KEY"));
}

export function getAiConfig(): AiConfig {
  const apiKey = Deno.env.get("AI_API_KEY") || Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) {
    throw new Error(
      "AI_API_KEY is not configured. Create a free Gemini API key in Google AI Studio and set it as a Supabase secret.",
    );
  }

  const model = Deno.env.get("AI_MODEL") || DEFAULT_MODEL;
  const fallbackModel = Deno.env.get("AI_FALLBACK_MODEL") ?? DEFAULT_FALLBACK_MODEL;
  // Set AI_REASONING_EFFORT to "default" to let the provider decide (needed for non-Gemini providers).
  const reasoningEffort = Deno.env.get("AI_REASONING_EFFORT") ?? DEFAULT_REASONING_EFFORT;

  return {
    apiKey,
    baseUrl: (Deno.env.get("AI_BASE_URL") || DEFAULT_BASE_URL).replace(/\/+$/, ""),
    model,
    fallbackModel: fallbackModel && fallbackModel !== model ? fallbackModel : null,
    reasoningEffort: reasoningEffort && reasoningEffort !== "default" ? reasoningEffort : null,
  };
}

function send(config: AiConfig, model: string, payload: Record<string, unknown>): Promise<Response> {
  const body: Record<string, unknown> = { ...payload, model };
  if (config.reasoningEffort && body.reasoning_effort === undefined) {
    body.reasoning_effort = config.reasoningEffort;
  }
  return fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

/**
 * Calls the chat-completions endpoint. A temporarily overloaded model (503) is retried once;
 * an exhausted quota or a second overload (429/503) falls back to AI_FALLBACK_MODEL.
 */
export async function chatCompletions(payload: Record<string, unknown>): Promise<Response> {
  const config = getAiConfig();
  let response = await send(config, config.model, payload);

  if (response.status === 503) {
    await response.body?.cancel();
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    response = await send(config, config.model, payload);
  }

  if ((response.status === 429 || response.status === 503) && config.fallbackModel) {
    console.warn(`AI model ${config.model} unavailable (${response.status}); using ${config.fallbackModel}`);
    await response.body?.cancel();
    response = await send(config, config.fallbackModel, payload);
  }

  return response;
}

export async function readChatText(response: Response): Promise<string> {
  if (!response.ok) {
    const errorText = await response.text();
    console.error("AI provider error:", response.status, errorText);
    if (response.status === 429) {
      throw new Error("AI quota exceeded. Wait a moment and try again.");
    }
    throw new Error(`AI provider error: ${response.status}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== "string" || content.trim().length === 0) {
    throw new Error("AI provider returned an empty response");
  }
  return content;
}
