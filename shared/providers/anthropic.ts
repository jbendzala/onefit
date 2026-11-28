import { postJson, ProviderError, type Provider } from "./types.ts";

const TOOL = "record_meal";

/** Forced tool use = schema-shaped output on every Claude model. */
export const anthropic: Provider = async (req, apiKey) => {
  const body = {
    model: req.model,
    max_tokens: req.maxOutputTokens,
    ...(req.temperature !== null ? { temperature: req.temperature } : {}),
    system: req.system,
    tools: [{ name: TOOL, description: "Record the meal's ingredients and estimated grams.", input_schema: req.jsonSchema }],
    tool_choice: { type: "tool", name: TOOL },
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
  const block = (json.content ?? []).find((b: any) => b.type === "tool_use");
  const text = (json.content ?? []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
  if (!block && !text) throw new ProviderError(`empty response (stop_reason=${json.stop_reason})`);
  return {
    output: block ? block.input : text,
    rawText: block ? JSON.stringify(block.input) : text,
    usage: { inputTokens: json.usage?.input_tokens ?? 0, outputTokens: json.usage?.output_tokens ?? 0 },
    modelVersion: json.model,
  };
};
