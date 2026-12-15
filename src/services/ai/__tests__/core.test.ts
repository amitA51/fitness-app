import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AiConsentScope, grantAiShareConsent, hasAiShareConsent } from '../aiConsent';
import { AI_CONTEXT_MAX_CHARS, fitContext, withPersona } from '../config';
import {
  AIError,
  type AIProvider,
  LocalFallbackProvider,
  RemoteProvider,
  extractErrorDetails,
  resetAIProvider,
  setAIProvider,
  streamAiChat,
} from '../core';
import { humanizeAIError } from '../errorMessages';
import { useAiAvailability } from '../useAiAvailability';
import { useAiChatStream } from '../useAiChatStream';

type FetchArgs = Parameters<typeof fetch>;

const mockUseAuth = vi.fn<[], { user: { id: string } | null }>(() => ({
  user: { id: 'user-1' },
}));
const mockIsSupabaseConfigured = vi.fn<[], boolean>(() => true);

vi.mock('../../../contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../../../lib/supabase', () => ({
  isSupabaseConfigured: () => mockIsSupabaseConfigured(),
  supabase: null,
  supabaseFetch: vi.fn(),
}));

function makeSseResponse(chunks: (string | Uint8Array)[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
  });
}

function makeJsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function createTestProvider(
  fetchFn: typeof fetch,
  overrides: Partial<ConstructorParameters<typeof RemoteProvider>[0]> = {}
): RemoteProvider {
  return new RemoteProvider({
    supabaseUrl: 'https://example.supabase.co',
    supabaseAnonKey: 'anon.jwt.key',
    fetchFn,
    getAccessToken: async () => 'user-access-token',
    retries: 1,
    timeoutMs: 2_000,
    ...overrides,
  });
}

describe('extractErrorDetails', () => {
  it('extracts structured error code, message, and retryAfter from a direct Response', async () => {
    const res = makeJsonResponse(
      {
        error: {
          code: 'rate_limit',
          message: 'חרגתם ממכסת הבקשות, נסו שוב בעוד 2 דקות.',
          retryAfter: 120,
        },
        error_hebrew: 'חרגתם ממכסת הבקשות, נסו שוב בעוד 2 דקות.',
        retry_after: 120,
      },
      429,
      { 'Retry-After': '120' }
    );

    const details = await extractErrorDetails(res);
    expect(details).toEqual({
      code: 'rate_limit',
      message: 'חרגתם ממכסת הבקשות, נסו שוב בעוד 2 דקות.',
      status: 429,
      retryAfter: 120,
    });
  });

  it('extracts error when FunctionsHttpError sets context directly to Response', async () => {
    const response = makeJsonResponse(
      {
        error: {
          code: 'premium_required',
          message: 'The AI coach requires an active subscription',
        },
      },
      402
    );
    const functionsHttpError = {
      name: 'FunctionsHttpError',
      message: 'Edge Function returned a non-2xx status code',
      context: response,
    };

    const details = await extractErrorDetails(functionsHttpError);
    expect(details).toEqual({
      code: 'premium_required',
      message: 'The AI coach requires an active subscription',
      status: 402,
      retryAfter: undefined,
    });
  });

  it('normalizes legacy 429 string error payloads and Retry-After header', async () => {
    const res = makeJsonResponse(
      {
        error: 'rate_limit_exceeded',
        error_hebrew: 'חרגתם ממכסת הבקשות',
        retry_after: 180,
      },
      429
    );

    const details = await extractErrorDetails(res);
    expect(details.code).toBe('rate_limit');
    expect(details.retryAfter).toBe(180);
    expect(details.status).toBe(429);
  });

  it('falls back to HTTP status mapping when body is not JSON', async () => {
    const res = new Response('Payload Too Large', {
      status: 413,
      headers: { 'Content-Type': 'text/plain' },
    });
    const details = await extractErrorDetails(res);
    expect(details.code).toBe('payload_too_large');
    expect(details.status).toBe(413);
  });
});

describe('RemoteProvider retries and error handling', () => {
  afterEach(() => {
    vi.useRealTimers();
    resetAIProvider();
  });

  it('propagates 429 retryAfter and NEVER retries rate_limit', async () => {
    const fetchFn = vi.fn<FetchArgs, Promise<Response>>(async () =>
      makeJsonResponse(
        {
          error: {
            code: 'rate_limit',
            message: 'חרגתם ממכסת הבקשות',
            retryAfter: 180,
          },
          retry_after: 180,
        },
        429,
        { 'Retry-After': '180' }
      )
    );
    const provider = createTestProvider(fetchFn, { retries: 2 });

    let caught: unknown;
    try {
      await provider.chat([{ role: 'user', content: 'שלום' }]);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AIError);
    expect((caught as AIError).code).toBe('rate_limit');
    expect((caught as AIError).status).toBe(429);
    expect((caught as AIError).retryAfter).toBe(180);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it.each([
    { status: 402, code: 'premium_required' },
    { status: 401, code: 'unauthorized' },
    { status: 400, code: 'bad_request' },
    { status: 413, code: 'payload_too_large' },
    { status: 503, code: 'entitlement_unavailable' },
  ] as const)('NEVER retries HTTP $status ($code)', async ({ status, code }) => {
    const fetchFn = vi.fn<FetchArgs, Promise<Response>>(async () =>
      makeJsonResponse({ error: { code, message: `failed: ${code}` } }, status)
    );
    const provider = createTestProvider(fetchFn, { retries: 2 });

    await expect(provider.chat([{ role: 'user', content: 'שאלה' }])).rejects.toMatchObject({
      name: 'AIError',
      code,
      status,
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('NEVER retries timeout errors', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn<FetchArgs, Promise<Response>>((_input, init) => {
      const signal = init?.signal;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    const provider = createTestProvider(fetchFn, { retries: 2, timeoutMs: 100 });

    const promise = provider.chat([{ role: 'user', content: 'בדיקה' }]);
    const assertion = expect(promise).rejects.toMatchObject({
      name: 'AIError',
      code: 'timeout',
    });

    await vi.advanceTimersByTimeAsync(150);
    await assertion;
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('NEVER retries cancelled requests (AbortSignal)', async () => {
    let onFetchStarted: () => void = () => {};
    const fetchStarted = new Promise<void>((resolve) => {
      onFetchStarted = resolve;
    });
    const fetchFn = vi.fn<FetchArgs, Promise<Response>>((_input, init) => {
      onFetchStarted();
      const signal = init?.signal;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener('abort', () => {
          reject(new DOMException('The operation was aborted', 'AbortError'));
        });
      });
    });
    const provider = createTestProvider(fetchFn, { retries: 2 });
    const controller = new AbortController();

    const promise = provider.chat([{ role: 'user', content: 'עצור' }], {
      signal: controller.signal,
    });
    await fetchStarted;
    controller.abort();

    await expect(promise).rejects.toMatchObject({
      name: 'AIError',
      code: 'cancelled',
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('retries transient 500 provider_down and succeeds on the next attempt', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const fetchFn = vi.fn<FetchArgs, Promise<Response>>(async () => {
      calls += 1;
      if (calls === 1) {
        return makeJsonResponse({ error: { code: 'provider_down', message: 'Upstream 500' } }, 500);
      }
      return makeJsonResponse({ content: 'תשובה תקינה' }, 200);
    });
    const provider = createTestProvider(fetchFn, { retries: 1 });

    const promise = provider.chat([{ role: 'user', content: 'מה לעשות?' }]);
    await vi.advanceTimersByTimeAsync(600);
    await expect(promise).resolves.toBe('תשובה תקינה');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('retries transient network_error and succeeds on the next attempt', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const fetchFn = vi.fn<FetchArgs, Promise<Response>>(async () => {
      calls += 1;
      if (calls === 1) {
        throw new TypeError('Failed to fetch');
      }
      return makeJsonResponse({ content: 'עבד בניסיון השני' }, 200);
    });
    const provider = createTestProvider(fetchFn, { retries: 1 });

    const promise = provider.chat([{ role: 'user', content: 'שלום' }]);
    await vi.advanceTimersByTimeAsync(600);
    await expect(promise).resolves.toBe('עבד בניסיון השני');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('forwards mode without forcing default temperature so server defaults apply', async () => {
    const capture: { body: Record<string, unknown> | null } = { body: null };
    const fetchFn = vi.fn<FetchArgs, Promise<Response>>(async (_input, init) => {
      capture.body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return makeJsonResponse({ content: '{"items":[]}' }, 200);
    });
    const provider = createTestProvider(fetchFn);

    await provider.chat([{ role: 'user', content: '2 ביצים' }], { mode: 'meal_parser' });

    expect(capture.body).not.toBeNull();
    expect(capture.body?.mode).toBe('meal_parser');
    expect(capture.body?.temperature).toBeUndefined();
    expect(capture.body?.stream).toBeUndefined();
  });
});

describe('RemoteProvider SSE streaming and AbortSignal cancellation', () => {
  afterEach(() => {
    resetAIProvider();
  });

  it('parses chunked SSE deltas including split UTF-8 Hebrew bytes and [DONE]', async () => {
    const encoder = new TextEncoder();
    const hebrewLine = 'data: {"choices":[{"delta":{"content":"שלום "}}]}\n\n';
    const hebrewBytes = encoder.encode(hebrewLine);
    // Byte 39..40 is the 2-byte UTF-8 sequence for 'ש' — split right between them.
    const part1 = hebrewBytes.slice(0, 40);
    const part2 = hebrewBytes.slice(40);

    const fetchFn = vi.fn<FetchArgs, Promise<Response>>(async (_input, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      expect(body.stream).toBe(true);
      expect(body.mode).toBe('coach');
      return makeSseResponse([
        ': keep-alive\n\n',
        part1,
        part2,
        'data: {"choices":[{"delta":{"content":"עולם"}}]}\n',
        '\n',
        'data: [DONE]\n\n',
      ]);
    });

    const provider = createTestProvider(fetchFn);
    const received: string[] = [];
    const full = await provider.chatStream(
      [{ role: 'user', content: 'היי' }],
      (chunk) => received.push(chunk),
      { mode: 'coach' }
    );

    expect(received).toEqual(['שלום ', 'עולם']);
    expect(full).toBe('שלום עולם');
  });

  it('falls back cleanly when server returns application/json during chatStream', async () => {
    const fetchFn = vi.fn<FetchArgs, Promise<Response>>(async () =>
      makeJsonResponse({ content: 'תשובה מרוכזת' }, 200)
    );
    const provider = createTestProvider(fetchFn);
    const deltas: string[] = [];

    const result = await provider.chatStream([{ role: 'user', content: 'שאלה' }], (c) =>
      deltas.push(c)
    );

    expect(result).toBe('תשובה מרוכזת');
    expect(deltas).toEqual(['תשובה מרוכזת']);
  });

  it('aborts an active SSE stream mid-flight without retrying', async () => {
    const encoder = new TextEncoder();
    const state: { controller: ReadableStreamDefaultController<Uint8Array> | null } = {
      controller: null,
    };
    const fetchFn = vi.fn<FetchArgs, Promise<Response>>(async () => {
      const stream = new ReadableStream<Uint8Array>({
        start(ctrl) {
          state.controller = ctrl;
          ctrl.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"חלק ראשון"}}]}\n\n'));
        },
      });
      return new Response(stream, {
        status: 200,
        headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
      });
    });

    const provider = createTestProvider(fetchFn, { retries: 2 });
    const abortController = new AbortController();
    const deltas: string[] = [];

    const streamPromise = provider.chatStream(
      [{ role: 'user', content: 'תן תוכנית' }],
      (chunk) => {
        deltas.push(chunk);
        abortController.abort();
      },
      { signal: abortController.signal }
    );

    await expect(streamPromise).rejects.toMatchObject({
      name: 'AIError',
      code: 'cancelled',
    });
    expect(deltas).toEqual(['חלק ראשון']);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(state.controller).not.toBeNull();
  });

  it('ignores non-object JSON SSE frames and stops emitting buffered deltas after onDelta aborts', async () => {
    const fetchFn = vi.fn<FetchArgs, Promise<Response>>(async () =>
      makeSseResponse([
        'data: null\n\ndata: 123\n\ndata: ["ignored"]\n\ndata: {"choices":[{"delta":{"content":"א"}}]}\n\ndata: {"choices":[{"delta":{"content":"ב"}}]}\n\ndata: [DONE]\n\n',
      ])
    );

    const provider = createTestProvider(fetchFn, { retries: 0 });
    const abortController = new AbortController();
    const deltas: string[] = [];

    const promise = provider.chatStream(
      [{ role: 'user', content: 'בדיקה' }],
      (chunk) => {
        deltas.push(chunk);
        abortController.abort();
      },
      { signal: abortController.signal }
    );

    await expect(promise).rejects.toMatchObject({ name: 'AIError', code: 'cancelled' });
    expect(deltas).toEqual(['א']);
  });

  it('streamAiChat falls back to provider.chat when chatStream is unavailable', async () => {
    setAIProvider(new LocalFallbackProvider());
    const chunks: string[] = [];
    const full = await streamAiChat([{ role: 'user', content: 'כמה שינה צריך?' }], (c) =>
      chunks.push(c)
    );

    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toBe(full);
    expect(full).toContain('שינה');
  });
});

describe('fitContext and withPersona budget enforcement', () => {
  it('truncates long multi-line context at a line boundary with ellipsis under 3900 chars', () => {
    const lines = Array.from(
      { length: 200 },
      (_, i) => `שורה מספר ${i + 1}: נתוני אימון של המשתמש`
    );
    const text = lines.join('\n');
    expect(text.length).toBeGreaterThan(AI_CONTEXT_MAX_CHARS);

    const fitted = fitContext(text);
    expect(fitted.length).toBeLessThanOrEqual(AI_CONTEXT_MAX_CHARS);
    expect(fitted.endsWith('…')).toBe(true);
    expect(fitted).toContain('שורה מספר 1:');
  });

  it('ensures withPersona never emits a message exceeding 3900 chars', () => {
    const bigSystem = Array.from({ length: 250 }, (_, i) => `תרגיל ${i}: 100 ק״ג x 5`).join('\n');
    const out = withPersona([
      { role: 'system', content: bigSystem },
      { role: 'user', content: 'מה לעשות היום?' },
    ]);

    expect(out.some((m) => m.role === 'system')).toBe(false);
    for (const msg of out) {
      expect(msg.content.length).toBeLessThanOrEqual(AI_CONTEXT_MAX_CHARS);
    }
  });
});

describe('humanizeAIError', () => {
  it('interpolates retryAfter minutes on rate_limit errors', () => {
    expect(humanizeAIError(new AIError('rate_limit', 'limit', 429, 45))).toContain('דקה');
    expect(humanizeAIError(new AIError('rate_limit', 'limit', 429, 180))).toContain('3 דקות');
    expect(humanizeAIError(new AIError('rate_limit', 'limit', 429))).toContain('יותר מדי בקשות');
  });

  it('maps all new AIErrorCode variants to Hebrew messages', () => {
    expect(humanizeAIError(new AIError('premium_required', 'pay'))).toContain('מנוי');
    expect(humanizeAIError(new AIError('unauthorized', '401'))).toContain('להתחבר');
    expect(humanizeAIError(new AIError('payload_too_large', '413'))).toContain('ארוכה מדי');
    expect(humanizeAIError(new AIError('bad_request', '400'))).toContain('לעבד');
    expect(humanizeAIError(new AIError('cancelled', 'stop'))).toContain('הופסקה');
    expect(humanizeAIError(new AIError('entitlement_unavailable', '503'))).toContain('לאמת');
  });

  it('maps DOMException AbortError and TimeoutError cleanly', () => {
    expect(humanizeAIError(new DOMException('aborted', 'AbortError'))).toContain('הופסקה');
    expect(humanizeAIError(new DOMException('timed out', 'TimeoutError'))).toContain('זמן רב');
  });
});

describe('aiConsent scopes', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('preserves legacy keys and stores new scopes under sparkos_ai_consent_${scope}', () => {
    grantAiShareConsent('exercise');
    expect(localStorage.getItem('ai_share_consent_v1')).not.toBeNull();
    expect(hasAiShareConsent('exercise')).toBe(true);

    const newScopes: AiConsentScope[] = ['coach', 'workout_builder', 'exercise_swap', 'debrief'];
    for (const scope of newScopes) {
      expect(hasAiShareConsent(scope)).toBe(false);
      grantAiShareConsent(scope);
      expect(localStorage.getItem(`sparkos_ai_consent_${scope}`)).not.toBeNull();
      expect(hasAiShareConsent(scope)).toBe(true);
    }
  });

  it('handles storage exceptions and invalid Date without throwing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    expect(hasAiShareConsent('coach')).toBe(false);
    expect(() => grantAiShareConsent('coach', new Date('invalid'))).not.toThrow();
  });
});

describe('useAiChatStream', () => {
  afterEach(() => {
    resetAIProvider();
  });

  it('accumulates streamed deltas, supports stop(), reset(), and aborts on unmount', async () => {
    const state: {
      capturedSignal?: AbortSignal;
      releaseSecondChunk: (() => void) | null;
    } = {
      capturedSignal: undefined,
      releaseSecondChunk: null,
    };

    const streamingProvider: AIProvider = {
      isAvailable: () => true,
      chat: async () => 'fallback',
      chatStream: async (_messages, onDelta, options) => {
        state.capturedSignal = options?.signal;
        onDelta('שלום ');
        await new Promise<void>((resolve, reject) => {
          state.releaseSecondChunk = resolve;
          options?.signal?.addEventListener('abort', () => {
            reject(new AIError('cancelled', 'Request cancelled'));
          });
        });
        onDelta('עולם');
        return 'שלום עולם';
      },
    };
    setAIProvider(streamingProvider);

    const { result, unmount } = renderHook(() => useAiChatStream());

    let sendPromise!: Promise<string | null>;
    act(() => {
      sendPromise = result.current.send([{ role: 'user', content: 'היי' }]);
    });

    expect(result.current.isStreaming).toBe(true);
    expect(result.current.streamingText).toBe('שלום ');

    let finalText: string | null = null;
    await act(async () => {
      state.releaseSecondChunk?.();
      finalText = await sendPromise;
    });

    expect(finalText).toBe('שלום עולם');
    expect(result.current.isStreaming).toBe(false);
    expect(result.current.streamingText).toBe('שלום עולם');
    expect(result.current.error).toBeNull();

    // Start another stream and call stop() mid-flight
    let stopPromise!: Promise<string | null>;
    act(() => {
      stopPromise = result.current.send([{ role: 'user', content: 'שני' }]);
    });
    expect(result.current.isStreaming).toBe(true);

    let stoppedResult: string | null = 'not-null';
    await act(async () => {
      result.current.stop();
      stoppedResult = await stopPromise;
    });
    expect(state.capturedSignal?.aborted).toBe(true);
    expect(stoppedResult).toBeNull();
    expect(result.current.isStreaming).toBe(false);
    expect(result.current.error).toBeNull();

    // reset() clears accumulated text
    act(() => {
      result.current.reset();
    });
    expect(result.current.streamingText).toBe('');

    // Start a third stream and unmount — signal must abort automatically
    act(() => {
      void result.current.send([{ role: 'user', content: 'שלישי' }]);
    });
    const unmountSignal = state.capturedSignal;
    expect(unmountSignal?.aborted).toBe(false);

    unmount();
    expect(unmountSignal?.aborted).toBe(true);
  });

  it('treats raw AbortError and external signal abort as silent cancellation without setting error', async () => {
    const onError = vi.fn();
    setAIProvider({
      isAvailable: () => true,
      chat: async () => {
        throw new DOMException('The user aborted a request.', 'AbortError');
      },
    });

    const { result } = renderHook(() => useAiChatStream({ onError }));
    const controller = new AbortController();

    let res: string | null = 'unset';
    await act(async () => {
      res = await result.current.send([{ role: 'user', content: 'בדיקה' }], {
        signal: controller.signal,
      });
    });

    expect(res).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.isStreaming).toBe(false);
    expect(onError).not.toHaveBeenCalled();
  });
});

describe('useAiAvailability', () => {
  const originalOnLine = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');

  const setNavigatorOnline = (value: boolean) => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => value,
    });
  };

  beforeEach(() => {
    mockIsSupabaseConfigured.mockReturnValue(true);
    mockUseAuth.mockReturnValue({ user: { id: 'user-1' } });
    setNavigatorOnline(true);
  });

  afterEach(() => {
    if (originalOnLine) {
      Object.defineProperty(Navigator.prototype, 'onLine', originalOnLine);
    }
  });

  it('reports ok, guest, offline, and unconfigured states accurately', () => {
    const { result, rerender } = renderHook(() => useAiAvailability());
    expect(result.current).toEqual({
      available: true,
      reason: 'ok',
      isGuest: false,
      isOffline: false,
    });

    // Goes offline via browser event
    act(() => {
      setNavigatorOnline(false);
      window.dispatchEvent(new Event('offline'));
    });
    expect(result.current).toEqual({
      available: false,
      reason: 'offline',
      isGuest: false,
      isOffline: true,
    });

    // Back online, becomes guest
    act(() => {
      setNavigatorOnline(true);
      window.dispatchEvent(new Event('online'));
    });
    mockUseAuth.mockReturnValue({ user: null });
    rerender();
    expect(result.current).toEqual({
      available: false,
      reason: 'guest',
      isGuest: true,
      isOffline: false,
    });

    // Unconfigured Supabase (isSupabaseConfigured is a static env check, so mount fresh)
    mockIsSupabaseConfigured.mockReturnValue(false);
    const { result: unconfigured } = renderHook(() => useAiAvailability());
    expect(unconfigured.current).toEqual({
      available: false,
      reason: 'unconfigured',
      isGuest: true,
      isOffline: false,
    });
  });
});
