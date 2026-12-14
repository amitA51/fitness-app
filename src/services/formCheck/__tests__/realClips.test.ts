// Real camera footage, replayed: MediaPipe "lite" landmarks recorded from
// public Pexels clips (source and license inside each fixture), 15 fps, x/y
// rounded to 0.001. Every clip shows clean technique, so the analyser must
// count exactly and say nothing. The synthetic skeletons in the other tests
// can't catch what these did: a start position held for only a moment, a
// wide stance read as caving knees, a leaning shin read as a shallow lunge.
import { describe, expect, it } from 'vitest';
import { DEPTH_REARM, type FormEvent, createAnalyser } from '../analyser';
import type { MoveKind } from '../rules';

interface Fixture {
  kind: MoveKind;
  reps: number;
  width: number;
  height: number;
  /** [seconds, x0, y0, visibility0, x1, …] — null when nobody was found. */
  frames: Array<[number, number[] | null]>;
}

const FIXTURES = import.meta.glob<Fixture>('./fixtures/*.json', { eager: true, import: 'default' });
const CLIPS = ['squat-side-1', 'squat-front-1', 'lunge-side-1', 'raise-front-1', 'pushup-side-1'];

function replay(id: string, onFrame?: (t: number, a: ReturnType<typeof createAnalyser>) => void) {
  const clip = FIXTURES[`./fixtures/${id}.json`];
  if (!clip) throw new Error(`missing fixture ${id}`);
  const a = createAnalyser({ width: clip.width, height: clip.height, kind: clip.kind });
  const events: FormEvent[] = [];
  for (const [t, flat] of clip.frames) {
    const lm = flat
      ? Array.from({ length: flat.length / 3 }, (_, i) => ({
          x: flat[i * 3] ?? 0,
          y: flat[i * 3 + 1] ?? 0,
          visibility: flat[i * 3 + 2] ?? 0,
        }))
      : null;
    events.push(...a.step(lm, t * 1000));
    onFrame?.(t * 1000, a);
  }
  events.push(...a.endSet());
  return { clip, events };
}

describe('form-check analyser — real recorded clips', () => {
  for (const id of CLIPS) {
    it(`${id}: counts every rep and finds nothing wrong`, () => {
      const { clip, events } = replay(id);
      const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
      expect(reps).toHaveLength(clip.reps);
      expect(reps.flatMap((r) => r.faults)).toEqual([]);
      expect(reps.filter((r) => r.unclear)).toEqual([]);
      expect(events.filter((e) => e.type === 'cue')).toEqual([]);
    });
  }
});

describe('live depth gauge — real recorded clips', () => {
  for (const id of ['squat-side-1', 'pushup-side-1', 'lunge-side-1']) {
    it(`${id}: reaches the line on every (clean) rep and empties between reps`, () => {
      const depth: [number, number | null][] = [];
      const { events } = replay(id, (t, a) => depth.push([t, a.depth]));
      const reps = events.filter((e): e is Extract<FormEvent, { type: 'rep' }> => e.type === 'rep');
      const inRep = (t: number, pad: number) =>
        reps.some((r) => t >= r.startedAt - pad && t <= r.startedAt + r.durationMs + pad);
      for (const r of reps) {
        const peak = Math.max(
          ...depth
            .filter(([t]) => t >= r.startedAt && t <= r.startedAt + r.durationMs)
            .map(([, v]) => v ?? 0)
        );
        expect(peak).toBeGreaterThanOrEqual(1);
      }
      const between = depth.filter(([t, v]) => v != null && !inRep(t, 300)).map(([, v]) => v ?? 0);
      expect(Math.min(...between)).toBeLessThan(0.1);
      // The live beep (once past the line, re-armed below DEPTH_REARM) fires once per rep.
      let armed = true;
      let beeps = 0;
      for (const [, v] of depth) {
        if (v == null) continue;
        if (v < DEPTH_REARM) armed = true;
        else if (v >= 1 && armed) {
          armed = false;
          beeps += 1;
        }
      }
      expect(beeps).toBe(reps.length);
    });
  }
});
