import { postJson, ProviderError, type Provider } from "./types.ts";

export const gemini: Provider = async (req, apiKey) => {
  const body = {
    systemInstruction: { parts: [{ text: req.system }] },
    contents: [{
      role: "user",
      parts: [
        ...req.images.map((i) => ({ inline_data: { mime_type: i.mediaType, data: i.base64 } })),
        { text: req.userText },
      ],
    }],
    generationConfig: {
      ...(req.temperature !== null ? { temperature: req.temperature } : {}),
      maxOutputTokens: req.maxOutputTokens,
      responseMimeType: "application/json",
      responseJsonSchema: req.jsonSchema,
    },
    ...req.extra,
  };
  const json = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(req.model)}:generateContent`,
    { "x-goog-api-key": apiKey },
    body,
    req.timeoutMs,
  );
  const cand = json.candidates?.[0];
  const text = (cand?.content?.parts ?? []).filter((p: any) => p.text && !p.thought).map((p: any) => p.text).join("");
  if (!text) throw new ProviderError(`empty response (finishReason=${cand?.finishReason ?? json.promptFeedback?.blockReason})`);
  const u = json.usageMetadata ?? {};
  return {
    output: text,
    rawText: text,
    // thinking tokens are billed as output
    usage: { inputTokens: u.promptTokenCount ?? 0, outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) },
    modelVersion: json.modelVersion,
  };
};
