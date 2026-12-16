// Real-footage calibration & anti-jitter stress suite for side-view bench press
// (with circular weight plates partially occluding the wrist, upper-body framing
// with knees cropped off-screen, and walk-in / sit-up transitions at clip edges).
import { describe, expect, it, vi } from 'vitest';
import { type FormEvent, createAnalyser } from '../analyser';
import type { Landmark } from '../geometry';
import type { Point3 } from '../jointCounter';
import { RULE } from '../rules';
import {
  MAX_SPOKEN_PER_RULE_PER_SET,
  MIN_CUE_GAP_MS,
  RULE_COOLDOWN_MS,
  type SpeechLike,
  createSpeaker,
  createVoice,
} from '../voice';
import fullFixture from './fixtures/bench-side-calibration-full.json';
import liteFixture from './fixtures/bench-side-calibration-lite.json';

interface BenchCalibrationFixture {
  readonly source: string;
  readonly model: string;
  readonly kind: 'bench';
  readonly reps: number;
  readonly width: number;
  readonly height: number;
  /** [seconds, flat2d (99 nums) | null, flat3d (99 nums) | null] */
  readonly frames: ReadonlyArray<
    readonly [number, readonly number[] | null, readonly number[] | null]
  >;
}

const LITE = liteFixture as unknown as BenchCalibrationFixture;
const FULL = fullFixture as unknown as BenchCalibrationFixture;

function unpackLm(flat: readonly number[] | null): Landmark[] | null {
  if (!flat) return null;
  const count = Math.floor(flat.length / 3);
  const out = new Array<Landmark>(count);
  for (let i = 0; i < count; i++) {
    out[i] = {
      x: flat[i * 3] ?? 0,
      y: flat[i * 3 + 1] ?? 0,
      visibility: flat[i * 3 + 2] ?? 0,
    };
  }
  return out;
}

function unpackWorld(flat: readonly number[] | null): Point3[] | null {
  if (!flat) return null;
  const count = Math.floor(flat.length / 3);
  const out = new Array<Point3>(count);
  for (let i = 0; i < count; i++) {
    out[i] = {
      x: flat[i * 3] ?? 0,
      y: flat[i * 3 + 1] ?? 0,
      z: flat[i * 3 + 2] ?? 0,
    };
  }
  return out;
}

function replayCalibration(
  fixture: BenchCalibrationFixture,
  opts: {
    startSec?: number;
    useWorld: boolean;
    mutateFrame?: (lm: Landmark[], idx: number) => Landmark[];
  }
) {
  const startSec = opts.startSec ?? 0;
  const a = createAnalyser({ width: fixture.width, height: fixture.height, kind: fixture.kind });
  const events: FormEvent[] = [];
  for (let idx = 0; idx < fixture.frames.length; idx++) {
    const entry = fixture.frames[idx];
    if (!entry) continue;
    const [tSec, flatLm, flatWorld] = entry;
    if (tSec < startSec) continue;
    const rawLm = unpackLm(flatLm);
    const lm = rawLm && opts.mutateFrame ? opts.mutateFrame(rawLm, idx) : rawLm;
    const world = opts.useWorld ? unpackWorld(flatWorld) : null;
    events.push(...a.step(lm, Math.round(tSec * 1000), world));
  }
  events.push(...a.endSet());
  const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
  const cues = events.filter((e): e is Extract<FormEvent, { type: 'cue' }> => e.type === 'cue');
  const set = events.find((e): e is Extract<FormEvent, { type: 'set' }> => e.type === 'set');
  return { a, events, reps, cues, set };
}

describe('real-video bench press calibration — exact 13/13 reps across lite & full', () => {
  const models: ReadonlyArray<readonly [string, BenchCalibrationFixture]> = [
    ['MediaPipe lite', LITE],
    ['MediaPipe full', FULL],
  ];

  for (const [label, fixture] of models) {
    it(`${label} — full clip (walk-in + 13 reps + exit) with 3D world landmarks`, () => {
      const { reps, cues, set } = replayCalibration(fixture, { startSec: 0, useWorld: true });
      expect(set?.mode).toBe('reps');
      if (set?.mode === 'reps') {
        expect(set.reps).toBe(13);
        expect(set.judged).not.toBe(false);
      }
      expect(reps.length - (set?.mode === 'reps' ? (set.dropped?.length ?? 0) : 0)).toBe(13);
      expect(reps.flatMap((r) => r.faults)).toEqual([]);
      expect(cues).toEqual([]);
    });

    it(`${label} — full clip (walk-in + 13 reps + exit) in pure 2D mode`, () => {
      const { reps, cues, set } = replayCalibration(fixture, { startSec: 0, useWorld: false });
      expect(set?.mode).toBe('reps');
      if (set?.mode === 'reps') {
        expect(set.reps).toBe(13);
        expect(set.judged).not.toBe(false);
      }
      expect(reps.length - (set?.mode === 'reps' ? (set.dropped?.length ?? 0) : 0)).toBe(13);
      expect(reps.flatMap((r) => r.faults)).toEqual([]);
      expect(cues).toEqual([]);
    });

    it(`${label} — already lying on bench (t >= 6.5s) with 3D world landmarks`, () => {
      const { reps, cues, set } = replayCalibration(fixture, { startSec: 6.5, useWorld: true });
      expect(set?.mode).toBe('reps');
      if (set?.mode === 'reps') {
        expect(set.reps).toBe(13);
        expect(set.judged).not.toBe(false);
      }
      expect(reps).toHaveLength(13);
      expect(reps.flatMap((r) => r.faults)).toEqual([]);
      expect(cues).toEqual([]);
      // Every controlled rep must have realistic duration & spacing (zero rep-jump bursts).
      for (let i = 0; i < reps.length; i++) {
        expect(reps[i]!.durationMs).toBeGreaterThanOrEqual(700);
        if (i > 0) {
          const prevEnd = reps[i - 1]!.startedAt + reps[i - 1]!.durationMs;
          expect(reps[i]!.startedAt + reps[i]!.durationMs - prevEnd).toBeGreaterThanOrEqual(1200);
        }
      }
    });
  }
});

describe('anti-jitter plate-occlusion resilience — zero rep jumps under wrist spikes', () => {
  it('survives periodic 1-frame severe wrist-occlusion glitches without phantom rep jumps or dropFast spam', () => {
    const { reps, cues, set } = replayCalibration(FULL, {
      startSec: 6.5,
      useWorld: true,
      mutateFrame(lm, idx) {
        // Every 11th frame, throw the near wrist way off position as if a black weight plate
        // briefly fooled the detector into a 1-frame spike.
        if (idx % 11 !== 0) return lm;
        return lm.map((p, i) =>
          i === 15 || i === 16
            ? { ...p, x: Math.min(0.95, p.x + 0.14), y: Math.max(0.05, p.y - 0.14) }
            : p
        );
      },
    });
    expect(set?.mode).toBe('reps');
    if (set?.mode === 'reps') {
      expect(set.reps).toBe(13);
    }
    expect(reps).toHaveLength(13);
    expect(cues.filter((c) => c.id === 'dropFast')).toEqual([]);
    expect(reps.flatMap((r) => r.faults).filter((f) => f === 'dropFast')).toEqual([]);
  });
});

describe('voice coach anti-spam & non-bursting TTS queue', () => {
  it('enforces 12s per-rule cooldown across clean reps and caps repeats at 2 per set', () => {
    let clock = 0;
    const speak = vi.fn();
    const v = createVoice(speak, 'cue', { now: () => clock });
    const makeRep = (n: number, faults: ('dropFast' | 'hipUp')[]) => ({
      type: 'rep' as const,
      n,
      faults,
      detail: '',
      startedAt: clock,
      durationMs: 1200,
      unclear: false,
      judged: true,
    });

    // Rep 1: faulty dropFast -> spoken (#1)
    v.hear([makeRep(1, ['dropFast'])]);
    // Rep 2 (2s later): clean -> count only
    clock += 2000;
    v.hear([makeRep(2, [])]);
    // Rep 3 (4s after rep 1): dropFast again -> MUST be suppressed by 12s cooldown even after clean rep 2!
    clock += 2000;
    v.hear([makeRep(3, ['dropFast'])]);
    // Rep 4 (15s after rep 1): dropFast -> spoken (#2, hits per-set cap of 2)
    clock += RULE_COOLDOWN_MS + 1000;
    v.hear([makeRep(4, ['dropFast'])]);
    // Rep 5 (30s after rep 1): dropFast again -> MUST be suppressed by per-set cap (MAX_SPOKEN_PER_RULE_PER_SET = 2)!
    clock += RULE_COOLDOWN_MS + 3000;
    v.hear([makeRep(5, ['dropFast'])]);

    const dropCalls = speak.mock.calls.filter(([t]) => String(t).includes(RULE.dropFast.cue));
    expect(dropCalls).toHaveLength(MAX_SPOKEN_PER_RULE_PER_SET);
    // All 5 rep numbers were still announced!
    expect(speak).toHaveBeenCalledTimes(5);
  });

  it('spaces different cues by at least MIN_CUE_GAP_MS', () => {
    let clock = 1000;
    const speak = vi.fn();
    const v = createVoice(speak, 'cue', { now: () => clock });
    v.hear([{ type: 'cue', id: 'dropFast' }]);
    clock += 1000; // < MIN_CUE_GAP_MS (3.5s)
    v.hear([{ type: 'cue', id: 'hipUp' }]);
    expect(speak).toHaveBeenCalledTimes(1);
    clock += MIN_CUE_GAP_MS + 100;
    v.hear([{ type: 'cue', id: 'hipUp' }]);
    expect(speak).toHaveBeenCalledTimes(2);
  });

  it('never piles up stale rep numbers behind an urgent cue in createSpeaker()', () => {
    const utterances: Array<{
      text: string;
      onend?: (() => void) | null;
      onerror?: (() => void) | null;
    }> = [];
    const synth: SpeechLike = {
      speaking: false,
      cancel: vi.fn(),
      speak: vi.fn((u: SpeechSynthesisUtterance) => {
        utterances.push(u as unknown as { text: string; onend?: (() => void) | null });
        (synth as { speaking: boolean }).speaking = true;
      }),
      getVoices: () => [],
    };
    class FakeUtterance {
      lang = '';
      rate = 1;
      voice: SpeechSynthesisVoice | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public readonly text: string) {}
    }

    const speak = createSpeaker(synth, FakeUtterance as unknown as typeof SpeechSynthesisUtterance);
    // Start an urgent cue
    speak('לאט למטה', true);
    // While urgent cue is still speaking, 4 rep numbers arrive rapidly
    speak('שלוש', false);
    speak('ארבע', false);
    speak('חמש', false);
    speak('שש', false);
    // Only the urgent cue was sent to synth so far (NO FIFO pile-up!)
    expect(utterances.map((u) => u.text)).toEqual(['לאט למטה']);
    // Urgent cue finishes -> ONLY the single latest number ('שש') flushes!
    (synth as { speaking: boolean }).speaking = false;
    utterances[0]!.onend?.();
    expect(utterances.map((u) => u.text)).toEqual(['לאט למטה', 'שש']);
  });
});
