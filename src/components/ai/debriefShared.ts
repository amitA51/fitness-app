// ============================================================================
// debriefShared — Pure formatting, abort detection & reducer for AI debriefs
// ============================================================================

import { AIError } from '../../services/ai/core';

export type DebriefPhase = 'idle' | 'consent' | 'streaming' | 'done' | 'error';

export interface DebriefState<T> {
  phase: DebriefPhase;
  result: T | null;
  streamedText: string;
  error: string | null;
}

export type DebriefAction<T> =
  | { type: 'RESET'; cached: T | null; phase?: DebriefPhase }
  | { type: 'SET_PHASE'; phase: DebriefPhase }
  | { type: 'START_STREAM' }
  | { type: 'CHUNK'; text: string }
  | { type: 'DONE'; result: T }
  | { type: 'ERROR'; message: string };

export function createInitialDebriefState<T>(cached: T | null): DebriefState<T> {
  return {
    phase: cached ? 'done' : 'idle',
    result: cached,
    streamedText: '',
    error: null,
  };
}

export function debriefReducer<T>(
  state: DebriefState<T>,
  action: DebriefAction<T>
): DebriefState<T> {
  switch (action.type) {
    case 'RESET':
      return {
        phase: action.phase ?? (action.cached ? 'done' : 'idle'),
        result: action.cached,
        streamedText: '',
        error: null,
      };
    case 'SET_PHASE':
      return { ...state, phase: action.phase };
    case 'START_STREAM':
      return {
        ...state,
        phase: 'streaming',
        streamedText: '',
        error: null,
      };
    case 'CHUNK':
      return { ...state, streamedText: action.text };
    case 'DONE':
      return {
        ...state,
        phase: 'done',
        result: action.result,
        error: null,
      };
    case 'ERROR':
      return {
        ...state,
        phase: 'error',
        error: action.message,
      };
    default:
      return state;
  }
}

export function stripMarkdownLine(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, '')
    .replace(/\*\*|__/g, '')
    .trim();
}

export function isAbortLike(err: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  if (err instanceof AIError && err.code === 'cancelled') return true;
  if (err instanceof Error && err.name === 'AbortError') return true;
  return false;
}
