// ============================================================================
// useAiChatStream — reusable React hook for SSE-streamed AI responses
// ============================================================================
// Manages an AbortController per request, live token accumulation, stop/reset
// controls, stale-request guarding, and automatic abort on unmount.

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type AIChatOptions, AIError, type AIMessage, streamAiChat } from './core';
import { humanizeAIError } from './errorMessages';

export interface UseAiChatStreamOptions {
  /** Fired for each incoming delta chunk along with the accumulated text so far. */
  onDelta?: (chunk: string, accumulated: string) => void;
  /** Fired when a stream completes cleanly with the full text. */
  onComplete?: (fullText: string) => void;
  /** Fired when a stream fails with a non-cancellation error. */
  onError?: (error: unknown, message: string) => void;
}

export interface SendAiStreamOptions extends Omit<AIChatOptions, 'signal'> {
  /** Optional external AbortSignal combined with the hook's internal controller. */
  signal?: AbortSignal;
}

export interface UseAiChatStreamResult {
  /** Live accumulated text for the current or most recent stream. */
  streamingText: string;
  /** True while a streaming request is in flight. */
  isStreaming: boolean;
  /** Human-readable Hebrew error message, or null when healthy. */
  error: string | null;
  /** Underlying thrown error for callers inspecting error.code or retryAfter. */
  rawError: unknown;
  /** Start streaming a response; resolves with full text, or null on cancel/error. */
  send: (messages: AIMessage[], options?: SendAiStreamOptions) => Promise<string | null>;
  /** Alias for `send`. */
  start: (messages: AIMessage[], options?: SendAiStreamOptions) => Promise<string | null>;
  /** Abort the active stream immediately while keeping any text streamed so far. */
  stop: () => void;
  /** Abort any active stream and clear streamingText and error state. */
  reset: () => void;
}

export function useAiChatStream(hookOptions?: UseAiChatStreamOptions): UseAiChatStreamResult {
  const [streamingText, setStreamingText] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rawError, setRawError] = useState<unknown>(null);

  const controllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);
  const callbacksRef = useRef<UseAiChatStreamOptions | undefined>(hookOptions);

  useLayoutEffect(() => {
    callbacksRef.current = hookOptions;
  }, [hookOptions]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, []);

  const stop = useCallback(() => {
    requestIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    if (mountedRef.current) {
      setIsStreaming(false);
    }
  }, []);

  const reset = useCallback(() => {
    requestIdRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    if (mountedRef.current) {
      setIsStreaming(false);
      setStreamingText('');
      setError(null);
      setRawError(null);
    }
  }, []);

  const send = useCallback(
    async (messages: AIMessage[], options?: SendAiStreamOptions): Promise<string | null> => {
      // Cancel any prior in-flight stream before starting a new one.
      controllerRef.current?.abort();
      const requestId = ++requestIdRef.current;

      const outerSignal = options?.signal;
      if (outerSignal?.aborted) {
        controllerRef.current = null;
        if (mountedRef.current) {
          setIsStreaming(false);
        }
        return null;
      }

      const controller = new AbortController();
      controllerRef.current = controller;

      const onOuterAbort = () => controller.abort(outerSignal?.reason);
      outerSignal?.addEventListener('abort', onOuterAbort, { once: true });

      if (mountedRef.current) {
        setStreamingText('');
        setError(null);
        setRawError(null);
        setIsStreaming(true);
      }

      let accumulated = '';

      try {
        const chatOptions: AIChatOptions = {
          signal: controller.signal,
          ...(options?.mode !== undefined ? { mode: options.mode } : {}),
          ...(options?.temperature !== undefined ? { temperature: options.temperature } : {}),
          ...(options?.maxTokens !== undefined ? { maxTokens: options.maxTokens } : {}),
        };
        const fullText = await streamAiChat(
          messages,
          (chunk) => {
            if (
              !mountedRef.current ||
              requestIdRef.current !== requestId ||
              controller.signal.aborted
            ) {
              return;
            }
            accumulated += chunk;
            setStreamingText(accumulated);
            callbacksRef.current?.onDelta?.(chunk, accumulated);
          },
          chatOptions
        );

        if (
          !mountedRef.current ||
          requestIdRef.current !== requestId ||
          controller.signal.aborted
        ) {
          return null;
        }

        controllerRef.current = null;
        setStreamingText(fullText);
        setIsStreaming(false);
        callbacksRef.current?.onComplete?.(fullText);
        return fullText;
      } catch (err) {
        if (!mountedRef.current || requestIdRef.current !== requestId) {
          return null;
        }

        controllerRef.current = null;
        setIsStreaming(false);

        const isAbortError =
          controller.signal.aborted ||
          (err instanceof AIError && err.code === 'cancelled') ||
          (typeof err === 'object' &&
            err !== null &&
            (err as { name?: unknown }).name === 'AbortError');
        if (isAbortError) {
          return null;
        }

        const message = humanizeAIError(err);
        setError(message);
        setRawError(err);
        callbacksRef.current?.onError?.(err, message);
        return null;
      } finally {
        if (controllerRef.current === controller) {
          controllerRef.current = null;
        }
        outerSignal?.removeEventListener('abort', onOuterAbort);
      }
    },
    []
  );

  return {
    streamingText,
    isStreaming,
    error,
    rawError,
    send,
    start: send,
    stop,
    reset,
  };
}
