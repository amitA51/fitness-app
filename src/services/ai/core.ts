// ============================================================================
// AI Core - ממשק ספק AI כללי עם factory pattern ותמיכה ב-SSE streaming
// ============================================================================
//
// יש שני providers:
//   - LocalFallbackProvider: תשובות מבוססות-חוקים, לא דורש חיבור
//   - RemoteProvider: קורא ל-Edge Function ai-chat ב-Supabase, שמתווכת ל-PoloAI
//
// הבחירה מי פעיל נעשית ב-src/services/ai/bootstrap.ts
// ============================================================================

import { isSupabaseConfigured, supabase, supabaseFetch } from '../../lib/supabase';
import {
  AI_DEFAULT_MODEL,
  AI_FUNCTION_NAME,
  AI_MAX_TOKENS,
  AI_REQUEST_TIMEOUT_MS,
  withPersona,
} from './config';

export type AiTaskMode =
  | 'coach'
  | 'running_coach'
  | 'meal_parser'
  | 'workout_builder'
  | 'exercise_swap'
  | 'debrief';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  // Stable id + ISO timestamp are stamped on persisted chat messages so the
  // cloud sync layer (unionMessagesById) can union per-device appends without
  // dropping history. Optional because transient prompt messages built for a
  // single provider call (system prompts, grounding) are never persisted.
  id?: string;
  timestamp?: string;
}

export type AIMessage = ChatMessage;

export interface AIChatOptions {
  signal?: AbortSignal | undefined;
  mode?: AiTaskMode | undefined;
  temperature?: number | undefined;
  maxTokens?: number | undefined;
}

export interface AIProvider {
  chat(messages: AIMessage[], options?: AIChatOptions): Promise<string>;
  chatStream?(
    messages: AIMessage[],
    onDelta: (chunk: string) => void,
    options?: AIChatOptions
  ): Promise<string>;
  isAvailable(): boolean;
}

export interface AIConfig {
  provider: string;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

// ----------------------------------------------------------------------------
// שגיאות ממודלות - מאפשרות ל-UI להציג הודעה מתאימה
// ----------------------------------------------------------------------------

export type AIErrorCode =
  | 'config_error'
  | 'auth_error'
  | 'unauthorized'
  | 'premium_required'
  | 'entitlement_unavailable'
  | 'rate_limit'
  | 'payload_too_large'
  | 'bad_request'
  | 'cancelled'
  | 'network_error'
  | 'timeout'
  | 'provider_down'
  | 'bad_response'
  | 'unknown';

export class AIError extends Error {
  constructor(
    public code: AIErrorCode,
    message: string,
    public status?: number | undefined,
    public retryAfter?: number | undefined
  ) {
    super(message);
    this.name = 'AIError';
  }
}

const KNOWN_ERROR_CODES: ReadonlySet<AIErrorCode> = new Set([
  'config_error',
  'auth_error',
  'unauthorized',
  'premium_required',
  'entitlement_unavailable',
  'rate_limit',
  'payload_too_large',
  'bad_request',
  'cancelled',
  'network_error',
  'timeout',
  'provider_down',
  'bad_response',
  'unknown',
]);

/** ONLY transient transport/upstream failures are safe to retry. */
const RETRYABLE_ERROR_CODES: ReadonlySet<AIErrorCode> = new Set(['network_error', 'provider_down']);

function isRetryableAIError(error: unknown): boolean {
  return error instanceof AIError && RETRYABLE_ERROR_CODES.has(error.code);
}

function statusToErrorCode(status?: number): AIErrorCode {
  if (status === 401) return 'unauthorized';
  if (status === 402) return 'premium_required';
  if (status === 403) return 'auth_error';
  if (status === 413) return 'payload_too_large';
  if (status === 429) return 'rate_limit';
  if (status === 400) return 'bad_request';
  if (status === 504) return 'timeout';
  if (status && status >= 500) return 'provider_down';
  if (status && status >= 400) return 'bad_response';
  return 'unknown';
}

function normalizeErrorCode(raw: unknown, status?: number): AIErrorCode {
  if (typeof raw === 'string') {
    if (KNOWN_ERROR_CODES.has(raw as AIErrorCode)) return raw as AIErrorCode;
    if (raw === 'rate_limit_exceeded' || raw === 'rate_limited') return 'rate_limit';
    if (raw === 'unauthenticated') return 'unauthorized';
    if (raw === 'rate_limiter_unavailable' || raw === 'upstream_error') return 'provider_down';
    if (raw === 'method_not_allowed') return 'bad_request';
  }
  return statusToErrorCode(status);
}

function extractRetryAfter(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return undefined;
}

function isResponseLike(value: unknown): value is Response {
  return (
    value instanceof Response ||
    (typeof value === 'object' &&
      value !== null &&
      typeof (value as { json?: unknown }).json === 'function' &&
      typeof (value as { status?: unknown }).status === 'number')
  );
}

// ----------------------------------------------------------------------------
// LocalFallbackProvider - תשובות מוכנות מראש, בלי אינטרנט
// ----------------------------------------------------------------------------

export class LocalFallbackProvider implements AIProvider {
  isAvailable(): boolean {
    return true;
  }

  async chat(messages: AIMessage[], options?: AIChatOptions): Promise<string> {
    if (options?.signal?.aborted) {
      throw new AIError('cancelled', 'Request cancelled');
    }

    // If the system context carries a deterministic load recommendation, stay
    // consistent with it instead of returning generic keyword advice that could
    // contradict the math (e.g. "raise weight" while the engine says rest) — AW-5.
    const systemParts: string[] = [];
    let lastUserContent = '';
    for (const m of messages) {
      if (m.role === 'system') systemParts.push(m.content);
      else if (m.role === 'user') lastUserContent = m.content;
    }
    const systemText = systemParts.join('\n');
    const recMatch = systemText.match(/המלצת עומס מתמטית:\s*(push|maintain|deload|rest)/);
    const recKey = recMatch?.[1];
    if (recKey) {
      const lines: Record<string, string> = {
        rest: 'הנתונים מצביעים על עומס מצטבר גבוה — היום עדיף מנוחה. חזרו כשהמוכנות עולה.',
        deload: 'המוכנות נמוכה — אימון קל (דלואד): הורידו בערך 15-20% מהעומס ושמרו על טכניקה.',
        maintain: 'שמרו על העומס הנוכחי והתמקדו בביצוע נקי לפני שמעלים.',
        push: 'המוכנות טובה — אפשר להעלות עומס בהדרגה תוך שמירה על טכניקה.',
      };
      return lines[recKey] ?? 'שמרו על העומס הנוכחי והתמקדו בביצוע נקי לפני שמעלים.';
    }

    const query = lastUserContent.toLowerCase();

    if (query.includes('משקל') || query.includes('weight')) {
      return 'המלצה: העלו משקל ב-2.5% אם השלמתם את כל החזרות בקלות בשבוע שעבר. אם לא הצלחתם, שמרו על אותו משקל.';
    }
    if (query.includes('חזרות') || query.includes('reps')) {
      return 'להיפרטרופיה: 8-12 חזרות. לכוח: 3-6 חזרות. לסיבולת: 15+ חזרות. שמרו על טכניקה נכונה לפני שמוסיפים משקל.';
    }
    if (query.includes('מנוחה') || query.includes('rest')) {
      return 'זמן מנוחה מומלץ: כוח כבד - 3-5 דקות. היפרטרופיה - 60-90 שניות. סיבולת - 30-60 שניות.';
    }
    if (query.includes('תזונה') || query.includes('nutrition') || query.includes('אוכל')) {
      return 'לבניית שריר: 1.6-2.2 גרם חלבון לק״ג גוף. עודף קלורי של 300-500 קלוריות. שימו דגש על חלבון בכל ארוחה.';
    }
    if (query.includes('שינה') || query.includes('sleep')) {
      return 'שינה היא קריטית להתאוששות ובניית שריר. שאפו ל-7-9 שעות שינה בכל לילה. הימנעו ממסכים שעה לפני השינה.';
    }
    return 'המשיכו להתאמן בעקביות, שמרו על תזונה מאוזנת ומספיק שינה. עקביות היא המפתח לתוצאות.';
  }
}

// ----------------------------------------------------------------------------
// RemoteProvider - קורא ל-Edge Function ב-Supabase עם AbortSignal ו-SSE
// ----------------------------------------------------------------------------

export interface RemoteProviderOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  retries?: number;
  /** Optional overrides (primarily for testing). */
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  fetchFn?: typeof fetch;
  getAccessToken?: () => Promise<string | null>;
}

export class RemoteProvider implements AIProvider {
  private model: string;
  private customTemperature: number | undefined;
  private maxTokens: number;
  private timeoutMs: number;
  private retries: number;
  private supabaseUrl: string | undefined;
  private supabaseAnonKey: string | undefined;
  private fetchFn: typeof fetch | undefined;
  private getAccessToken: (() => Promise<string | null>) | undefined;

  constructor(opts: RemoteProviderOptions = {}) {
    this.model = opts.model ?? AI_DEFAULT_MODEL;
    this.customTemperature = opts.temperature;
    this.maxTokens = opts.maxTokens ?? AI_MAX_TOKENS;
    this.timeoutMs = opts.timeoutMs ?? AI_REQUEST_TIMEOUT_MS;
    this.retries = opts.retries ?? 1;
    this.supabaseUrl = opts.supabaseUrl;
    this.supabaseAnonKey = opts.supabaseAnonKey;
    this.fetchFn = opts.fetchFn;
    this.getAccessToken = opts.getAccessToken;
  }

  isAvailable(): boolean {
    if (this.fetchFn && this.supabaseUrl && this.supabaseAnonKey) return true;
    return isSupabaseConfigured();
  }

  async chat(messages: AIMessage[], options?: AIChatOptions): Promise<string> {
    if (options?.signal?.aborted) {
      throw new AIError('cancelled', 'Request cancelled');
    }

    const body = this.buildRequestBody(messages, options, false);

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      if (options?.signal?.aborted) {
        throw new AIError('cancelled', 'Request cancelled');
      }
      try {
        return await this.invokeOnce(body, options?.signal);
      } catch (e) {
        lastError = e;
        if (!isRetryableAIError(e) || attempt >= this.retries) {
          throw e instanceof AIError ? e : new AIError('unknown', String(e));
        }
        await delay(500 * (attempt + 1), options?.signal);
      }
    }
    throw lastError instanceof AIError ? lastError : new AIError('unknown', String(lastError));
  }

  async chatStream(
    messages: AIMessage[],
    onDelta: (chunk: string) => void,
    options?: AIChatOptions
  ): Promise<string> {
    if (options?.signal?.aborted) {
      throw new AIError('cancelled', 'Request cancelled');
    }

    const body = this.buildRequestBody(messages, options, true);

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      if (options?.signal?.aborted) {
        throw new AIError('cancelled', 'Request cancelled');
      }
      let emittedAnyDelta = false;
      const trackedOnDelta = (chunk: string) => {
        emittedAnyDelta = true;
        onDelta(chunk);
      };
      try {
        return await this.invokeStreamOnce(body, trackedOnDelta, options?.signal);
      } catch (e) {
        lastError = e;
        // Never retry after streaming has already emitted partial output.
        if (emittedAnyDelta || !isRetryableAIError(e) || attempt >= this.retries) {
          throw e instanceof AIError ? e : new AIError('unknown', String(e));
        }
        await delay(500 * (attempt + 1), options?.signal);
      }
    }
    throw lastError instanceof AIError ? lastError : new AIError('unknown', String(lastError));
  }

  private buildRequestBody(
    messages: AIMessage[],
    options: AIChatOptions | undefined,
    stream: boolean
  ): Record<string, unknown> {
    const body: Record<string, unknown> = {
      messages: withPersona(messages),
      model: this.model,
      maxTokens: options?.maxTokens ?? this.maxTokens,
    };

    if (options?.mode) {
      body.mode = options.mode;
    }

    // Only include temperature when explicitly specified by caller or custom
    // provider config (without a mode) so server-side mode defaults apply.
    const temperature =
      options?.temperature ?? (options?.mode ? undefined : this.customTemperature);
    if (temperature !== undefined) {
      body.temperature = temperature;
    }

    if (stream) {
      body.stream = true;
    }

    return body;
  }

  private resolveEndpoint(): { url: string; anonKey: string } | null {
    const clientMeta = supabase as unknown as {
      supabaseUrl?: string;
      supabaseKey?: string;
    } | null;
    const rawUrl =
      this.supabaseUrl ??
      (import.meta.env.VITE_SUPABASE_URL as string | undefined) ??
      clientMeta?.supabaseUrl;
    const anonKey =
      this.supabaseAnonKey ??
      (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ??
      clientMeta?.supabaseKey;
    if (!rawUrl || !anonKey) return null;
    return {
      url: `${rawUrl.replace(/\/+$/, '')}/functions/v1/${AI_FUNCTION_NAME}`,
      anonKey,
    };
  }

  private async resolveAccessToken(): Promise<string> {
    if (this.getAccessToken) {
      const token = await this.getAccessToken();
      if (!token) throw new AIError('unauthorized', 'Authentication required', 401);
      return token;
    }
    if (!supabase?.auth?.getSession) {
      throw new AIError('config_error', 'Supabase auth client not configured');
    }
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new AIError('network_error', 'Device is offline');
      }
      throw new AIError('unauthorized', error.message || 'Authentication required', 401);
    }
    const token = data.session?.access_token;
    if (!token) {
      throw new AIError('unauthorized', 'Authentication required', 401);
    }
    return token;
  }

  private getFetch(): typeof fetch {
    if (this.fetchFn) return this.fetchFn;
    if (typeof supabaseFetch === 'function') return supabaseFetch;
    return fetch;
  }

  private async invokeOnce(
    body: Record<string, unknown>,
    callerSignal?: AbortSignal
  ): Promise<string> {
    const endpoint = this.resolveEndpoint();
    if (endpoint) {
      return this.invokeDirect(endpoint, body, false, undefined, callerSignal);
    }

    // Compatibility fallback for partial test mocks that stub `supabase.functions.invoke`
    // without setting VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY.
    if (supabase?.functions?.invoke) {
      return this.invokeViaSupabaseFunctions(body, callerSignal);
    }

    throw new AIError('config_error', 'Supabase client not configured');
  }

  private async invokeStreamOnce(
    body: Record<string, unknown>,
    onDelta: (chunk: string) => void,
    callerSignal?: AbortSignal
  ): Promise<string> {
    const endpoint = this.resolveEndpoint();
    if (endpoint) {
      return this.invokeDirect(endpoint, body, true, onDelta, callerSignal);
    }

    // Fallback to buffered invoke when running against a partial functions.invoke mock.
    if (supabase?.functions?.invoke) {
      const { stream: _omitStream, ...nonStreamBody } = body;
      const content = await this.invokeViaSupabaseFunctions(nonStreamBody, callerSignal);
      if (callerSignal?.aborted) {
        throw new AIError('cancelled', 'Request cancelled');
      }
      if (content) onDelta(content);
      return content;
    }

    throw new AIError('config_error', 'Supabase client not configured');
  }

  private async invokeDirect(
    endpoint: { url: string; anonKey: string },
    body: Record<string, unknown>,
    stream: boolean,
    onDelta: ((chunk: string) => void) | undefined,
    callerSignal?: AbortSignal
  ): Promise<string> {
    if (callerSignal?.aborted) {
      throw new AIError('cancelled', 'Request cancelled');
    }

    const accessToken = await this.resolveAccessToken();
    if (callerSignal?.aborted) {
      throw new AIError('cancelled', 'Request cancelled');
    }

    const controller = new AbortController();
    let timedOut = false;

    const onCallerAbort = () => {
      controller.abort(callerSignal?.reason);
    };
    callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(
        new DOMException(`Request timed out after ${this.timeoutMs}ms`, 'TimeoutError')
      );
    }, this.timeoutMs);

    try {
      const fetchImpl = this.getFetch();
      const response = await fetchImpl(endpoint.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          apikey: endpoint.anonKey,
          'Content-Type': 'application/json',
          Accept: stream ? 'text/event-stream, application/json' : 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      // Headers have arrived; clear header timeout so SSE streams can flow freely.
      clearTimeout(timer);

      if (!response.ok) {
        const details = await extractErrorDetails(response);
        throw new AIError(details.code, details.message, details.status, details.retryAfter);
      }

      const contentType = (response.headers?.get?.('content-type') ?? '').toLowerCase();
      if (stream && onDelta && contentType.includes('text/event-stream')) {
        return await parseSseStream(response, onDelta, controller.signal);
      }

      const content = await parseJsonContentResponse(response);
      if (callerSignal?.aborted) {
        throw new AIError('cancelled', 'Request cancelled');
      }
      if (stream && onDelta && content) {
        onDelta(content);
      }
      return content;
    } catch (e) {
      if (e instanceof AIError) throw e;
      if (callerSignal?.aborted) {
        throw new AIError('cancelled', 'Request cancelled');
      }
      const errName = (e as { name?: string })?.name;
      if (timedOut || errName === 'TimeoutError') {
        throw new AIError('timeout', `Request timed out after ${this.timeoutMs}ms`);
      }
      if (errName === 'AbortError') {
        throw new AIError('cancelled', 'Request cancelled');
      }
      throw new AIError('network_error', e instanceof Error ? e.message : String(e));
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    }
  }

  private async invokeViaSupabaseFunctions(
    body: Record<string, unknown>,
    callerSignal?: AbortSignal
  ): Promise<string> {
    if (!supabase) {
      throw new AIError('config_error', 'Supabase client not configured');
    }
    if (callerSignal?.aborted) {
      throw new AIError('cancelled', 'Request cancelled');
    }

    const controller = new AbortController();
    let timedOut = false;

    const onCallerAbort = () => controller.abort(callerSignal?.reason);
    callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(
        new DOMException(`Request timed out after ${this.timeoutMs}ms`, 'TimeoutError')
      );
    }, this.timeoutMs);

    let onControllerAbort: (() => void) | undefined;
    try {
      const invokePromise = supabase.functions.invoke(AI_FUNCTION_NAME, {
        body,
        signal: controller.signal,
      });
      // Prevent unhandled rejection if abortPromise settles first.
      void invokePromise.catch(() => {});
      const abortPromise = new Promise<never>((_, reject) => {
        onControllerAbort = () => {
          if (callerSignal?.aborted) {
            reject(new AIError('cancelled', 'Request cancelled'));
          } else {
            reject(new AIError('timeout', `Request timed out after ${this.timeoutMs}ms`));
          }
        };
        controller.signal.addEventListener('abort', onControllerAbort, { once: true });
      });
      const { data, error } = await Promise.race([invokePromise, abortPromise]);

      if (error) {
        const details = await extractErrorDetails(error);
        throw new AIError(details.code, details.message, details.status, details.retryAfter);
      }

      return extractContentFromPayload(data);
    } catch (e) {
      if (e instanceof AIError) throw e;
      if (callerSignal?.aborted) {
        throw new AIError('cancelled', 'Request cancelled');
      }
      const errName = (e as { name?: string })?.name;
      if (timedOut || errName === 'TimeoutError') {
        throw new AIError('timeout', `Request timed out after ${this.timeoutMs}ms`);
      }
      if (errName === 'AbortError') {
        throw new AIError('cancelled', 'Request cancelled');
      }
      throw new AIError('network_error', e instanceof Error ? e.message : String(e));
    } finally {
      clearTimeout(timer);
      if (onControllerAbort) {
        controller.signal.removeEventListener('abort', onControllerAbort);
      }
      callerSignal?.removeEventListener('abort', onCallerAbort);
    }
  }
}

// ----------------------------------------------------------------------------
// helpers
// ----------------------------------------------------------------------------

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new AIError('cancelled', 'Request cancelled'));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new AIError('cancelled', 'Request cancelled'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function extractContentFromPayload(data: unknown): string {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new AIError('bad_response', 'Empty response from edge function');
  }

  const payload = data as {
    content?: unknown;
    error?: { code?: unknown; message?: unknown; retryAfter?: unknown } | string;
    error_hebrew?: unknown;
    retry_after?: unknown;
  };

  if (payload.error) {
    if (typeof payload.error === 'string') {
      throw new AIError(
        normalizeErrorCode(payload.error),
        typeof payload.error_hebrew === 'string' ? payload.error_hebrew : payload.error,
        undefined,
        extractRetryAfter(payload.retry_after)
      );
    }
    throw new AIError(
      normalizeErrorCode(payload.error.code),
      typeof payload.error.message === 'string' ? payload.error.message : 'Unknown error',
      undefined,
      extractRetryAfter(payload.error.retryAfter ?? payload.retry_after)
    );
  }

  if (typeof payload.content !== 'string') {
    throw new AIError('bad_response', 'No content field in response');
  }

  return payload.content;
}

async function parseJsonContentResponse(response: Response): Promise<string> {
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new AIError('bad_response', 'Invalid JSON response from edge function', response.status);
  }
  return extractContentFromPayload(data);
}

async function readNextChunk<T>(
  reader: ReadableStreamDefaultReader<T>,
  signal?: AbortSignal
): Promise<ReadableStreamReadResult<T>> {
  if (signal?.aborted) {
    throw new AIError('cancelled', 'Request cancelled');
  }
  if (!signal) {
    return reader.read();
  }
  return new Promise<ReadableStreamReadResult<T>>((resolve, reject) => {
    const onAbort = () => {
      void reader.cancel().catch(() => {});
      reject(new AIError('cancelled', 'Request cancelled'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    reader.read().then(
      (result) => {
        signal.removeEventListener('abort', onAbort);
        resolve(result);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

async function parseSseStream(
  response: Response,
  onDelta: (chunk: string) => void,
  signal?: AbortSignal
): Promise<string> {
  if (!response.body) {
    throw new AIError('bad_response', 'Empty stream response from edge function');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';
  let doneReceived = false;
  let streamEnded = false;

  const processLine = (rawLine: string): boolean => {
    const line = rawLine.trim();
    if (!line || line.startsWith(':')) return false;
    if (!line.startsWith('data:')) return false;

    const payload = line.slice(5).trim();
    if (!payload) return false;
    if (payload === '[DONE]') return true;

    let parsedUnknown: unknown;
    try {
      parsedUnknown = JSON.parse(payload);
    } catch {
      return false;
    }

    if (!parsedUnknown || typeof parsedUnknown !== 'object' || Array.isArray(parsedUnknown)) {
      return false;
    }

    const parsed = parsedUnknown as {
      choices?: Array<{
        delta?: { content?: string | null };
        message?: { content?: string | null };
      }>;
      content?: string;
      error?: { code?: unknown; message?: unknown; retryAfter?: unknown } | string;
    };

    if (parsed.error) {
      if (typeof parsed.error === 'string') {
        throw new AIError(normalizeErrorCode(parsed.error), parsed.error);
      }
      throw new AIError(
        normalizeErrorCode(parsed.error.code),
        typeof parsed.error.message === 'string' ? parsed.error.message : 'Stream error',
        undefined,
        extractRetryAfter(parsed.error.retryAfter)
      );
    }

    const delta =
      parsed.choices?.[0]?.delta?.content ??
      parsed.choices?.[0]?.message?.content ??
      parsed.content;

    if (typeof delta === 'string' && delta.length > 0) {
      if (signal?.aborted) {
        throw new AIError('cancelled', 'Request cancelled');
      }
      fullText += delta;
      onDelta(delta);
    }
    return false;
  };

  try {
    while (!doneReceived) {
      const { done, value } = await readNextChunk(reader, signal);
      if (done) {
        streamEnded = true;
        break;
      }
      if (!value || value.byteLength === 0) continue;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (processLine(line)) {
          doneReceived = true;
          break;
        }
      }
    }

    buffer += decoder.decode();
    if (!doneReceived && buffer.trim()) {
      for (const line of buffer.split(/\r?\n/)) {
        if (processLine(line)) break;
      }
    }
  } finally {
    if (!streamEnded) {
      await reader.cancel().catch(() => {});
    }
    try {
      reader.releaseLock();
    } catch {
      // Reader already released or cancelled.
    }
  }

  if (signal?.aborted) {
    throw new AIError('cancelled', 'Request cancelled');
  }

  if (fullText.length === 0) {
    throw new AIError('bad_response', 'Provider returned empty stream');
  }

  return fullText;
}

export interface ExtractedAIErrorDetails {
  code: AIErrorCode;
  message: string;
  status?: number | undefined;
  retryAfter?: number | undefined;
}

export async function extractErrorDetails(error: unknown): Promise<ExtractedAIErrorDetails> {
  const e = error as
    | {
        context?: unknown;
        message?: string;
        status?: number;
      }
    | null
    | undefined;

  // Supports:
  // 1) Direct Fetch Response (from supabaseFetch / fetch)
  // 2) @supabase/supabase-js FunctionsHttpError where `error.context instanceof Response`
  // 3) Legacy shape where `error.context.response` is a Response
  let response: Response | null = null;
  const ctx = e?.context;
  if (isResponseLike(error)) {
    response = error;
  } else if (isResponseLike(ctx)) {
    response = ctx;
  } else if (ctx && typeof ctx === 'object' && 'response' in ctx) {
    const nested = (ctx as { response?: unknown }).response;
    if (isResponseLike(nested)) {
      response = nested;
    }
  }

  const contextStatus =
    ctx && typeof ctx === 'object' && 'status' in ctx
      ? (ctx as { status?: number }).status
      : undefined;
  const status = response?.status ?? contextStatus ?? e?.status;
  const headerRetryAfter = extractRetryAfter(response?.headers?.get?.('retry-after'));

  if (response) {
    try {
      const readable = typeof response.clone === 'function' ? response.clone() : response;
      const rawBody: unknown = await readable.json();
      const body =
        rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
          ? (rawBody as {
              error?: { code?: unknown; message?: unknown; retryAfter?: unknown } | string;
              error_hebrew?: unknown;
              retry_after?: unknown;
            })
          : null;

      if (body?.error && typeof body.error === 'object') {
        const code = normalizeErrorCode(body.error.code, status);
        const message =
          typeof body.error.message === 'string' && body.error.message.trim().length > 0
            ? body.error.message
            : typeof body.error_hebrew === 'string'
              ? body.error_hebrew
              : (e?.message ?? 'Request failed');
        const retryAfter = extractRetryAfter(
          body.error.retryAfter ?? body.retry_after ?? headerRetryAfter
        );
        return { code, message, status, retryAfter };
      }

      if (typeof body?.error === 'string') {
        const code = normalizeErrorCode(body.error, status);
        const message =
          typeof body.error_hebrew === 'string' && body.error_hebrew.trim().length > 0
            ? body.error_hebrew
            : body.error;
        const retryAfter = extractRetryAfter(body.retry_after ?? headerRetryAfter);
        return { code, message, status, retryAfter };
      }
    } catch {
      /* fall through to HTTP status mapping */
    }
  }

  return {
    code: statusToErrorCode(status),
    message: e?.message ?? 'Request failed',
    status,
    retryAfter: headerRetryAfter,
  };
}

// ----------------------------------------------------------------------------
// DirectProvider (client-side, raw key) — REMOVED (security)
// ----------------------------------------------------------------------------
//
// A browser-side provider that called a paid AI provider directly was removed.
// It required the raw API key in the client, which Vite would inline into the
// public bundle — exposing the secret to every visitor. There is no safe way
// to send a provider API key from the browser.
//
// Any paid provider (currently PoloAI, https://poloai.top) MUST be routed
// through a Supabase Edge Function that reads the key from Supabase Secrets,
// exactly like POLOAI_API_KEY in supabase/functions/ai-chat. To switch
// provider, update PROVIDER_URL / ALLOWED_MODELS in that function and set the
// secret with: supabase secrets set POLOAI_API_KEY=...
// The client keeps using RemoteProvider, which never sees a key.

// ----------------------------------------------------------------------------
// Singleton provider + streaming helper
// ----------------------------------------------------------------------------

let currentProvider: AIProvider | null = null;

export function getAIProvider(): AIProvider {
  if (currentProvider === null) {
    currentProvider = isSupabaseConfigured() ? new RemoteProvider() : new LocalFallbackProvider();
  }
  return currentProvider;
}

export function setAIProvider(providerOrConfig: AIProvider | AIConfig): void {
  if (typeof (providerOrConfig as Partial<AIProvider>).chat === 'function') {
    currentProvider = providerOrConfig as AIProvider;
    return;
  }
  const config = providerOrConfig as AIConfig;
  if (config.apiKey && config.model) {
    currentProvider = new RemoteProvider({ model: config.model });
  } else {
    currentProvider = new LocalFallbackProvider();
  }
}

export function resetAIProvider(): void {
  currentProvider = new LocalFallbackProvider();
}

/**
 * Stream an AI reply using `provider.chatStream` when available, or fall back
 * cleanly to buffered `provider.chat` (emitting the full answer once).
 */
export async function streamAiChat(
  messages: AIMessage[],
  onDelta: (chunk: string) => void,
  options?: AIChatOptions
): Promise<string> {
  if (options?.signal?.aborted) {
    throw new AIError('cancelled', 'Request cancelled');
  }
  const provider = getAIProvider();
  if (typeof provider.chatStream === 'function') {
    return provider.chatStream(messages, onDelta, options);
  }
  const content = await provider.chat(messages, options);
  if (options?.signal?.aborted) {
    throw new AIError('cancelled', 'Request cancelled');
  }
  if (content) {
    onDelta(content);
  }
  return content;
}
