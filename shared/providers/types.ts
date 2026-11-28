export interface ImageInput {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
}

export interface AnalyzeRequest {
  model: string;
  system: string;
  userText: string;
  images: ImageInput[];
  jsonSchema: Record<string, unknown>;
  /** null = don't send (some reasoning models reject temperature). */
  temperature: number | null;
  /** Includes thinking tokens on models that think, so keep generous. */
  maxOutputTokens: number;
  /** Reasoning depth where supported (Claude: low|medium|high|xhigh|max). */
  effort?: string;
  timeoutMs: number;
  /** Provider-specific body fields merged last (e.g. thinking/reasoning config). */
  extra?: Record<string, unknown>;
}

export interface AnalyzeResponse {
  /** Parsed object if the provider returned structured output, else the raw text. */
  output: unknown;
  rawText: string;
  usage: { inputTokens: number; outputTokens: number };
  modelVersion?: string;
}

export type Provider = (req: AnalyzeRequest, apiKey: string) => Promise<AnalyzeResponse>;

export class ProviderError extends Error {
  constructor(message: string, readonly status?: number, readonly retryable = false, readonly body?: string) {
    super(message);
    this.name = "ProviderError";
  }
}

export async function postJson(url: string, headers: Record<string, string>, body: unknown, timeoutMs: number): Promise<any> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    const err = e as Error;
    const timeout = err.name === "TimeoutError" || err.name === "AbortError";
    throw new ProviderError(timeout ? `timeout after ${timeoutMs} ms` : `network: ${err.message}`, undefined, true);
  }
  const text = await res.text();
  if (!res.ok) {
    let detail = text.slice(0, 300);
    try {
      const j = JSON.parse(text);
      detail = String(j?.error?.message ?? j?.message ?? detail).split("\n")[0]!.slice(0, 200);
    } catch { /* not JSON */ }
    // Out of credits / no paid quota: retrying can't help, tell the user what to do.
    if (res.status === 429 && /quota|credit|billing/i.test(text)) {
      throw new ProviderError(`Vyčerpaný kredit nebo kvóta u poskytovatele (HTTP 429). Zkontroluj billing. (${detail})`, 429, false, text);
    }
    const retryable = res.status === 429 || res.status === 408 || res.status >= 500;
    const hint = res.status === 503 ? "Model je přetížený, zkus to za chvíli. " : res.status === 429 ? "Moc požadavků, zkus to za chvíli. " : "";
    throw new ProviderError(`${hint}HTTP ${res.status}: ${detail}`, res.status, retryable, text);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError(`non-JSON response: ${text.slice(0, 200)}`, res.status, false, text);
  }
}
