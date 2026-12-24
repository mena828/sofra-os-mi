import { notifyOwnerError } from "./errorAlert";

export type AiProviderId = "gemini" | "groq" | "openrouter" | "openai";

export interface ProviderAttemptResult {
  provider: AiProviderId;
  model: string;
  status: "connected" | "failed" | "rate_limited" | "unconfigured";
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

const lastProviderSnapshots: Record<AiProviderId, ProviderAttemptResult> = {
  gemini: { provider: "gemini", model: "gemini-2.5-flash", status: "unconfigured" },
  groq: { provider: "groq", model: "llama-3.3-70b-versatile", status: "unconfigured" },
  openrouter: { provider: "openrouter", model: "google/gemini-2.0-flash-001", status: "unconfigured" },
  openai: { provider: "openai", model: "gpt-4o-mini", status: "unconfigured" },
};

export function getAiRouterHealth(): ProviderAttemptResult[] {
  const geminiKey = Boolean(process.env.GEMINI_API_KEY?.trim());
  const groqKey = Boolean(process.env.GROQ_API_KEY?.trim());
  const openrouterKey = Boolean(process.env.OPENROUTER_API_KEY?.trim());
  const openaiKey = Boolean(process.env.OPENAI_API_KEY?.trim());

  const updateConfigStatus = (id: AiProviderId, hasKey: boolean): ProviderAttemptResult => {
    const snap = lastProviderSnapshots[id];
    if (!hasKey) return { ...snap, status: "unconfigured", error: undefined };
    if (snap.status === "unconfigured") return { ...snap, status: "connected" };
    return snap;
  };

  return [
    updateConfigStatus("gemini", geminiKey),
    updateConfigStatus("groq", groqKey),
    updateConfigStatus("openrouter", openrouterKey),
    updateConfigStatus("openai", openaiKey),
  ];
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
  const modelsToTry = ["gemini-2.5-flash", "gemini-2.0-flash"];
  let lastErr = "Unknown error";
  let lastStatus = 500;

  for (const model of modelsToTry) {
    try {
      const contents = messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.text }],
      }));
      const res = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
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
        lastErr = errData?.error?.message || `HTTP ${res.status}`;
        if (res.status === 401 || res.status === 403) break;
      }
    } catch (err) {
      lastErr = err instanceof Error && err.name === "AbortError" ? "Timeout (>9s)" : "Network error";
      lastStatus = 504;
    }
  }
  return { ok: false, model: modelsToTry[0], httpStatus: lastStatus, error: lastErr };
}

async function callOpenAiCompatibleProvider(
  url: string,
  apiKey: string,
  model: string,
  systemInstruction: string,
  messages: RouterMessage[],
  opts?: { jsonMode?: boolean; temperature?: number }
): Promise<{ ok: boolean; text?: string; model: string; httpStatus?: number; error?: string }> {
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
          ...(opts?.jsonMode ? { response_format: { type: "json_object" } } : {}),
          messages: [
            { role: "system", content: systemInstruction },
            ...messages.map((m) => ({ role: m.role, content: m.text })),
          ],
        }),
      },
      9000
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
      error: errData?.error?.message || `HTTP ${res.status}`,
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

/**
 * Multi-Provider AI Router with automatic failover:
 * Primary: Gemini -> Backup 1: Groq -> Backup 2: OpenRouter -> Backup 3: OpenAI
 */
export async function runAiWithFailover(params: {
  systemInstruction: string;
  messages: RouterMessage[];
  jsonMode?: boolean;
  temperature?: number;
}): Promise<AiRouterResponse> {
  const attempts: ProviderAttemptResult[] = [];
  const { systemInstruction, messages, jsonMode, temperature } = params;

  const providers: Array<{
    id: AiProviderId;
    key?: string;
    run: (key: string) => Promise<{ ok: boolean; text?: string; model: string; httpStatus?: number; error?: string }>;
  }> = [
    {
      id: "gemini",
      key: process.env.GEMINI_API_KEY?.trim(),
      run: (k) => callGeminiProvider(k, systemInstruction, messages, { jsonMode, temperature }),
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
          { jsonMode, temperature }
        ),
    },
    {
      id: "openrouter",
      key: process.env.OPENROUTER_API_KEY?.trim(),
      run: (k) =>
        callOpenAiCompatibleProvider(
          "https://openrouter.ai/api/v1/chat/completions",
          k,
          "google/gemini-2.0-flash-001",
          systemInstruction,
          messages,
          { jsonMode, temperature }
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
          { jsonMode, temperature }
        ),
    },
  ];

  for (const p of providers) {
    if (!p.key) {
      attempts.push({
        provider: p.id,
        model: lastProviderSnapshots[p.id].model,
        status: "unconfigured",
      });
      continue;
    }

    const t0 = Date.now();
    const res = await p.run(p.key);
    const latencyMs = Date.now() - t0;

    if (res.ok && res.text) {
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

    const status: ProviderAttemptResult["status"] = res.httpStatus === 429 ? "rate_limited" : "failed";
    const failAttempt: ProviderAttemptResult = {
      provider: p.id,
      model: res.model,
      status,
      httpStatus: res.httpStatus,
      error: res.error,
      latencyMs,
    };
    lastProviderSnapshots[p.id] = failAttempt;
    attempts.push(failAttempt);
    console.error(`[Sofra AI Router] Provider ${p.id} (${res.model}) failed:`, res.httpStatus, res.error);

    if (p.id === "gemini") {
      notifyOwnerError({
        errorKey: `ai_primary_failed_${res.httpStatus || "err"}`,
        area: "محرك الذكاء الاصطناعي الأساسي (Gemini)",
        message: `فشل المزوّد الأساسي (${res.error || res.httpStatus}) — تم التحويل للمزوّد الاحتياطي تلقائياً`,
        details: `Model: ${res.model} | HTTP: ${res.httpStatus || "N/A"}`,
      }).catch(() => {});
    }
  }

  return { ok: false, attempts };
}

export async function testAllAiProviders(): Promise<ProviderAttemptResult[]> {
  const results: ProviderAttemptResult[] = [];
  const pingMsg: RouterMessage[] = [{ role: "user", text: "قل: جاهز" }];

  const specs: Array<{
    id: AiProviderId;
    key?: string;
    run: (k: string) => Promise<{ ok: boolean; model: string; httpStatus?: number; error?: string }>;
  }> = [
    {
      id: "gemini",
      key: process.env.GEMINI_API_KEY?.trim(),
      run: (k) => callGeminiProvider(k, "أجب بكلمة واحدة فقط.", pingMsg, { temperature: 0 }),
    },
    {
      id: "groq",
      key: process.env.GROQ_API_KEY?.trim(),
      run: (k) =>
        callOpenAiCompatibleProvider(
          "https://api.groq.com/openai/v1/chat/completions",
          k,
          "llama-3.3-70b-versatile",
          "أجب بكلمة واحدة فقط.",
          pingMsg,
          { temperature: 0 }
        ),
    },
    {
      id: "openrouter",
      key: process.env.OPENROUTER_API_KEY?.trim(),
      run: (k) =>
        callOpenAiCompatibleProvider(
          "https://openrouter.ai/api/v1/chat/completions",
          k,
          "google/gemini-2.0-flash-001",
          "أجب بكلمة واحدة فقط.",
          pingMsg,
          { temperature: 0 }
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
          "أجب بكلمة واحدة فقط.",
          pingMsg,
          { temperature: 0 }
        ),
    },
  ];

  for (const s of specs) {
    if (!s.key) {
      results.push({
        provider: s.id,
        model: lastProviderSnapshots[s.id].model,
        status: "unconfigured",
      });
      continue;
    }
    const t0 = Date.now();
    const res = await s.run(s.key);
    const snap: ProviderAttemptResult = {
      provider: s.id,
      model: res.model,
      status: res.ok ? "connected" : res.httpStatus === 429 ? "rate_limited" : "failed",
      httpStatus: res.httpStatus,
      error: res.error,
      latencyMs: Date.now() - t0,
    };
    lastProviderSnapshots[s.id] = snap;
    results.push(snap);
  }
  return results;
}
