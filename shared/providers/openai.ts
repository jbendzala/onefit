import { postJson, ProviderError, type Provider } from "./types.ts";

export const openai: Provider = async (req, apiKey) => {
  const body = {
    model: req.model,
    messages: [
      { role: "system", content: req.system },
      {
        role: "user",
        content: [
          { type: "text", text: req.userText },
          ...req.images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.mediaType};base64,${i.base64}`, detail: "high" } })),
        ],
      },
    ],
    response_format: { type: "json_schema", json_schema: { name: "meal_analysis", strict: true, schema: req.jsonSchema } },
    max_completion_tokens: req.maxOutputTokens,
    ...(req.temperature !== null ? { temperature: req.temperature } : {}),
    ...req.extra,
  };
  const json = await postJson("https://api.openai.com/v1/chat/completions", { authorization: `Bearer ${apiKey}` }, body, req.timeoutMs);
  const msg = json.choices?.[0]?.message;
  if (msg?.refusal) throw new ProviderError(`refusal: ${msg.refusal}`);
  const text: string = msg?.content ?? "";
  if (!text) throw new ProviderError(`empty response (finish_reason=${json.choices?.[0]?.finish_reason})`);
  return {
    output: text,
    rawText: text,
    usage: { inputTokens: json.usage?.prompt_tokens ?? 0, outputTokens: json.usage?.completion_tokens ?? 0 },
    modelVersion: json.model,
  };
};
