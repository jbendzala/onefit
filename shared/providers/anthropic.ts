import { postJson, ProviderError, type Provider } from "./types.ts";

/**
 * Structured outputs (output_config.format) constrain the reply to our JSON schema.
 * Current Claude models (Haiku/Sonnet 5.5) reject forced tool_choice and sampling params,
 * so temperature is never sent here; depth is controlled with `effort` instead.
 */
export const anthropic: Provider = async (req, apiKey) => {
  const body = {
    model: req.model,
    max_tokens: req.maxOutputTokens,
    system: req.system,
    output_config: {
      format: { type: "json_schema", schema: req.jsonSchema },
      ...(req.effort ? { effort: req.effort } : {}),
    },
    messages: [{
      role: "user",
      content: [
        ...req.images.map((i) => ({ type: "image", source: { type: "base64", media_type: i.mediaType, data: i.base64 } })),
        { type: "text", text: req.userText },
      ],
    }],
    ...req.extra,
  };
  const json = await postJson(
    "https://api.anthropic.com/v1/messages",
    { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    body,
    req.timeoutMs,
  );
  if (json.stop_reason === "refusal") {
    throw new ProviderError(`refusal (${json.stop_details?.category ?? "unknown"})`);
  }
  if (json.stop_reason === "max_tokens") throw new ProviderError("output cut off at max_tokens");
  // Thinking blocks come first (empty text by default); the JSON is in the text block(s).
  const text = (json.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  if (!text) throw new ProviderError(`empty response (stop_reason=${json.stop_reason})`);
  return {
    output: text,
    rawText: text,
    usage: { inputTokens: json.usage?.input_tokens ?? 0, outputTokens: json.usage?.output_tokens ?? 0 },
    modelVersion: json.model,
  };
};
