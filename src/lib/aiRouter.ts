import { notifyOwnerError } from "./errorAlert";

export type AiProviderId =
  | "gemini"
  | "groq"
  | "openrouter"
  | "openai"
  | "cerebras"
  | "cloudflare"
  | "mistral";

export interface ProviderAttemptResult {
  provider: AiProviderId;
  model: string;
  status: "connected" | "failed" | "rate_limited" | "unconfigured" | "untested";
  httpStatus?: number;
  error?: string;
  latencyMs?: number;
}

export interface AiRouterResponse {
  ok: boolean;
  text?: string;
  provider?: AiProviderId;
  model?: string;
  attempts: ProviderAttemptResult[];
}

interface RouterMessage {
  role: "user" | "assistant";
  text: string;
}

interface CircuitState {
  openUntil: number;
  consecutiveFailures: number;
  lastStatus?: number;
  lastError?: string;
}

const DEFAULT_GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash",
  "gemini-1.5-flash",
];

export function getGeminiModels(): string[] {
  const envModel = process.env.GEMINI_MODEL?.trim();
  const list = envModel ? [envModel, ...DEFAULT_GEMINI_MODELS] : DEFAULT_GEMINI_MODELS;
  return Array.from(new Set(list.filter(Boolean)));
}

export function sanitizeAiError(raw: string, httpStatus?: number): string {
  const cleaned = String(raw || "")
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, "[REDACTED_KEY]")
    .replace(/sk-[0-9A-Za-z_-]{10,}/g, "[REDACTED_KEY]")
    .replace(/gsk_[0-9A-Za-z_-]{10,}/g, "[REDACTED_KEY]")
    .replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[^\s]+/gi, "$1[REDACTED]")
    .replace(/\s+/g, " ")
    .trim();

  const base = cleaned || (httpStatus ? `HTTP ${httpStatus}` : "Upstream error");
  return base.length > 140 ? `${base.slice(0, 137)}...` : base;
}

const lastProviderSnapshots: Record<AiProviderId, ProviderAttemptResult> = {
  gemini: { provider: "gemini", model: getGeminiModels()[0], status: "unconfigured" },
  groq: { provider: "groq", model: "llama-3.3-70b-versatile", status: "unconfigured" },
  openrouter: {
    provider: "openrouter",
    model: process.env.OPENROUTER_MODEL?.trim() || "google/gemini-2.0-flash-001",
    status: "unconfigured",
  },
  openai: { provider: "openai", model: "gpt-4o-mini", status: "unconfigured" },
  cerebras: { provider: "cerebras", model: "llama-3.3-70b", status: "unconfigured" },
  cloudflare: { provider: "cloudflare", model: "@cf/meta/llama-3.1-8b-instruct", status: "unconfigured" },
  mistral: { provider: "mistral", model: "mistral-small-latest", status: "unconfigured" },
};

const circuitBreakers = new Map<AiProviderId, CircuitState>();

function recordCircuitSuccess(id: AiProviderId) {
  circuitBreakers.delete(id);
}

function recordCircuitFailure(id: AiProviderId, httpStatus?: number, error?: string) {
  if (httpStatus !== 404 && httpStatus !== 429 && (!httpStatus || httpStatus < 500)) {
    return;
  }
  const prev = circuitBreakers.get(id);
  const consecutiveFailures = (prev?.consecutiveFailures || 0) + 1;
  let cooldownMs = 30_000 * Math.min(consecutiveFailures, 4);
  if (httpStatus === 404) cooldownMs = 120_000;
  else if (httpStatus === 429) cooldownMs = 60_000;

  circuitBreakers.set(id, {
    openUntil: Date.now() + cooldownMs,
    consecutiveFailures,
    lastStatus: httpStatus,
    lastError: error,
  });
}

function isCloudflareConfigured(): boolean {
  return Boolean(
    process.env.CLOUDFLARE_AI_API_TOKEN?.trim() && process.env.CLOUDFLARE_ACCOUNT_ID?.trim()
  );
}

export function getAiRouterHealth(): ProviderAttemptResult[] {
  const core: Array<{ id: AiProviderId; hasKey: boolean; model?: string }> = [
    { id: "gemini", hasKey: Boolean(process.env.GEMINI_API_KEY?.trim()), model: getGeminiModels()[0] },
    { id: "groq", hasKey: Boolean(process.env.GROQ_API_KEY?.trim()) },
    { id: "openrouter", hasKey: Boolean(process.env.OPENROUTER_API_KEY?.trim()) },
    { id: "openai", hasKey: Boolean(process.env.OPENAI_API_KEY?.trim()) },
  ];

  const optional: Array<{ id: AiProviderId; hasKey: boolean }> = [
    { id: "cerebras", hasKey: Boolean(process.env.CEREBRAS_API_KEY?.trim()) },
    { id: "cloudflare", hasKey: isCloudflareConfigured() },
    { id: "mistral", hasKey: Boolean(process.env.MISTRAL_API_KEY?.trim()) },
  ];

  const toStatus = (id: AiProviderId, hasKey: boolean, overrideModel?: string): ProviderAttemptResult => {
    const snap = lastProviderSnapshots[id];
    const model = snap.model || overrideModel || "";
    if (!hasKey) {
      return { provider: id, model: overrideModel || model, status: "unconfigured" };
    }
    if (snap.status === "unconfigured") {
      return { provider: id, model: overrideModel || model, status: "untested" };
    }
    return snap;
  };

  const results = core.map((c) => toStatus(c.id, c.hasKey, c.model));
  for (const opt of optional) {
    if (opt.hasKey) {
      results.push(toStatus(opt.id, true));
    }
  }
  return results;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 9000
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiProvider(
  apiKey: string,
  systemInstruction: string,
  messages: RouterMessage[],
  opts?: { jsonMode?: boolean; temperature?: number }
): Promise<{ ok: boolean; text?: string; model: string; httpStatus?: number; error?: string }> {
  const modelsToTry = getGeminiModels();
  let lastErr = "Unknown error";
  let lastStatus = 500;
  let lastModel = modelsToTry[0];

  for (const model of modelsToTry) {
    lastModel = model;
    try {
      const contents = messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.text }],
      }));
      const res = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            generationConfig: {
              temperature: opts?.temperature ?? 0.65,
              ...(opts?.jsonMode ? { responseMimeType: "application/json" } : {}),
            },
          }),
        },
        9000
      );
      lastStatus = res.status;
      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return { ok: true, text: String(text), model, httpStatus: res.status };
        lastErr = "Empty candidate response";
      } else {
        const errData = await res.json().catch(() => ({}));
        lastErr = sanitizeAiError(errData?.error?.message || `HTTP ${res.status}`, res.status);
        if (res.status === 401 || res.status === 403) break;
      }
    } catch (err) {
      lastErr = err instanceof Error && err.name === "AbortError" ? "Timeout (>9s)" : "Network error";
      lastStatus = 504;
    }
  }
  return { ok: false, model: lastModel, httpStatus: lastStatus, error: sanitizeAiError(lastErr, lastStatus) };
}

async function callOpenAiCompatibleProvider(
  url: string,
  apiKey: string,
  model: string,
  systemInstruction: string,
  messages: RouterMessage[],
  opts?: { jsonMode?: boolean; temperature?: number; maxTokens?: number; timeoutMs?: number }
): Promise<{ ok: boolean; text?: string; model: string; httpStatus?: number; error?: string }> {
  const timeoutMs = opts?.timeoutMs ?? 12000;
  try {
    const res = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          temperature: opts?.temperature ?? 0.65,
          max_tokens: opts?.maxTokens ?? 4096,
          ...(opts?.jsonMode ? { response_format: { type: "json_object" } } : {}),
          messages: [
            { role: "system", content: systemInstruction },
            ...messages.map((m) => ({ role: m.role, content: m.text })),
          ],
        }),
      },
      timeoutMs
    );
    if (res.ok) {
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content;
      if (text) return { ok: true, text: String(text), model, httpStatus: res.status };
      return { ok: false, model, httpStatus: res.status, error: "Empty choices response" };
    }
    const errData = await res.json().catch(() => ({}));
    return {
      ok: false,
      model,
      httpStatus: res.status,
      error: sanitizeAiError(errData?.error?.message || `HTTP ${res.status}`, res.status),
    };
  } catch (err) {
    return {
      ok: false,
      model,
      httpStatus: 504,
      error: err instanceof Error && err.name === "AbortError" ? "Timeout (>9s)" : "Network error",
    };
  }
}

type ProviderSpec = {
  id: AiProviderId;
  key?: string;
  optional?: boolean;
  run: (key: string) => Promise<{ ok: boolean; text?: string; model: string; httpStatus?: number; error?: string }>;
};

function buildProviderSpecs(
  systemInstruction: string,
  messages: RouterMessage[],
  opts?: { jsonMode?: boolean; temperature?: number }
): ProviderSpec[] {
  const cfAccount = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const cfToken = process.env.CLOUDFLARE_AI_API_TOKEN?.trim();

  return [
    {
      id: "gemini",
      key: process.env.GEMINI_API_KEY?.trim(),
      run: (k) => callGeminiProvider(k, systemInstruction, messages, opts),
    },
    {
      id: "groq",
      key: process.env.GROQ_API_KEY?.trim(),
      run: (k) =>
        callOpenAiCompatibleProvider(
          "https://api.groq.com/openai/v1/chat/completions",
          k,
          "llama-3.3-70b-versatile",
          systemInstruction,
          messages,
          opts
        ),
    },
    {
      id: "openrouter",
      key: process.env.OPENROUTER_API_KEY?.trim(),
      run: (k) =>
        callOpenAiCompatibleProvider(
          "https://openrouter.ai/api/v1/chat/completions",
          k,
          process.env.OPENROUTER_MODEL?.trim() || "google/gemini-2.0-flash-001",
          systemInstruction,
          messages,
          { ...opts, maxTokens: 4096, timeoutMs: 15000 }
        ),
    },
    {
      id: "openai",
      key: process.env.OPENAI_API_KEY?.trim(),
      run: (k) =>
        callOpenAiCompatibleProvider(
          "https://api.openai.com/v1/chat/completions",
          k,
          "gpt-4o-mini",
          systemInstruction,
          messages,
          opts
        ),
    },
    {
      id: "cerebras",
      optional: true,
      key: process.env.CEREBRAS_API_KEY?.trim(),
      run: (k) =>
        callOpenAiCompatibleProvider(
          "https://api.cerebras.ai/v1/chat/completions",
          k,
          process.env.CEREBRAS_MODEL?.trim() || "llama-3.3-70b",
          systemInstruction,
          messages,
          opts
        ),
    },
    {
      id: "cloudflare",
      optional: true,
      key: cfAccount && cfToken ? cfToken : undefined,
      run: (k) =>
        callOpenAiCompatibleProvider(
          `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cfAccount || "")}/ai/v1/chat/completions`,
          k,
          process.env.CLOUDFLARE_AI_MODEL?.trim() || "@cf/meta/llama-3.1-8b-instruct",
          systemInstruction,
          messages,
          opts
        ),
    },
    {
      id: "mistral",
      optional: true,
      key: process.env.MISTRAL_API_KEY?.trim(),
      run: (k) =>
        callOpenAiCompatibleProvider(
          "https://api.mistral.ai/v1/chat/completions",
          k,
          process.env.MISTRAL_MODEL?.trim() || "mistral-small-latest",
          systemInstruction,
          messages,
          opts
        ),
    },
  ];
}

/**
 * Multi-Provider AI Router with automatic failover & in-memory circuit breaker:
 * Primary: Gemini -> Groq -> OpenRouter -> OpenAI (+ optional Cerebras / Cloudflare / Mistral)
 */
export async function runAiWithFailover(params: {
  systemInstruction: string;
  messages: RouterMessage[];
  jsonMode?: boolean;
  temperature?: number;
}): Promise<AiRouterResponse> {
  const attempts: ProviderAttemptResult[] = [];
  const { systemInstruction, messages, jsonMode, temperature } = params;
  const providers = buildProviderSpecs(systemInstruction, messages, { jsonMode, temperature });

  for (const p of providers) {
    if (!p.key) {
      if (!p.optional) {
        attempts.push({
          provider: p.id,
          model: lastProviderSnapshots[p.id].model,
          status: "unconfigured",
        });
      }
      continue;
    }

    const cb = circuitBreakers.get(p.id);
    if (cb && cb.openUntil > Date.now()) {
      attempts.push({
        provider: p.id,
        model: lastProviderSnapshots[p.id].model,
        status: cb.lastStatus === 429 ? "rate_limited" : "failed",
        httpStatus: cb.lastStatus,
        error: cb.lastError ? `Cooldown (${cb.lastError})` : "Cooldown active",
        latencyMs: 0,
      });
      continue;
    }

    const t0 = Date.now();
    const res = await p.run(p.key);
    const latencyMs = Date.now() - t0;

    if (res.ok && res.text) {
      recordCircuitSuccess(p.id);
      const okAttempt: ProviderAttemptResult = {
        provider: p.id,
        model: res.model,
        status: "connected",
        httpStatus: res.httpStatus,
        latencyMs,
      };
      lastProviderSnapshots[p.id] = okAttempt;
      attempts.push(okAttempt);
      return { ok: true, text: res.text, provider: p.id, model: res.model, attempts };
    }

    const safeError = sanitizeAiError(res.error || `HTTP ${res.httpStatus || 500}`, res.httpStatus);
    recordCircuitFailure(p.id, res.httpStatus, safeError);

    const status: ProviderAttemptResult["status"] = res.httpStatus === 429 ? "rate_limited" : "failed";
    const failAttempt: ProviderAttemptResult = {
      provider: p.id,
      model: res.model,
      status,
      httpStatus: res.httpStatus,
      error: safeError,
      latencyMs,
    };
    lastProviderSnapshots[p.id] = failAttempt;
    attempts.push(failAttempt);
    console.error(`[Sofra AI Router] Provider ${p.id} (${res.model}) failed:`, res.httpStatus, safeError);

    if (p.id === "gemini") {
      notifyOwnerError({
        errorKey: `ai_primary_failed_${res.httpStatus || "err"}`,
        area: "محرك الذكاء الاصطناعي الأساسي (Gemini)",
        message: `فشل المزوّد الأساسي (${safeError}) — تم التحويل للمزوّد الاحتياطي تلقائياً`,
        details: `Model: ${res.model} | HTTP: ${res.httpStatus || "N/A"}`,
      }).catch(() => {});
    }
  }

  return { ok: false, attempts };
}

export async function testAllAiProviders(): Promise<ProviderAttemptResult[]> {
  const results: ProviderAttemptResult[] = [];
  const pingMsg: RouterMessage[] = [{ role: "user", text: "قل: جاهز" }];
  const specs = buildProviderSpecs("أجب بكلمة واحدة فقط.", pingMsg, { temperature: 0 });

  for (const s of specs) {
    if (!s.key) {
      if (!s.optional) {
        const unconf: ProviderAttemptResult = {
          provider: s.id,
          model: lastProviderSnapshots[s.id].model,
          status: "unconfigured",
        };
        lastProviderSnapshots[s.id] = unconf;
        results.push(unconf);
      }
      continue;
    }

    const t0 = Date.now();
    const res = await s.run(s.key);
    const safeError = res.error ? sanitizeAiError(res.error, res.httpStatus) : undefined;
    if (res.ok) {
      recordCircuitSuccess(s.id);
    } else {
      recordCircuitFailure(s.id, res.httpStatus, safeError);
    }

    const snap: ProviderAttemptResult = {
      provider: s.id,
      model: res.model,
      status: res.ok ? "connected" : res.httpStatus === 429 ? "rate_limited" : "failed",
      httpStatus: res.httpStatus,
      error: safeError,
      latencyMs: Date.now() - t0,
    };
    lastProviderSnapshots[s.id] = snap;
    results.push(snap);
  }
  return results;
}
