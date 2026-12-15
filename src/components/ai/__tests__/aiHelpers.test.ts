import { describe, expect, it } from 'vitest';
import { AIError } from '../../../services/ai/core';
import type { TrainingLoadResult } from '../../../services/trainingLoadService';
import { parseCoachMessageBlocks } from '../chat/coachHelpers';
import {
  createInitialDebriefState,
  debriefReducer,
  isAbortLike,
  stripMarkdownLine,
} from '../debriefShared';
import {
  builderReducer,
  createInitialBuilderState,
  inferInitialGoal,
  pickSuggestedMuscles,
  summarizeMuscleStatuses,
} from '../workoutBuilder/builderHelpers';

describe('coachHelpers — parseCoachMessageBlocks', () => {
  it('parses markdown headings, takeaway tones, bullets, numbered steps, and plain lines', () => {
    const raw = [
      '## נקודת תשומת לב:',
      '- הפחיתו 10% משקל בסקוואט',
      '## ניתוח טכניקה מהמצלמה',
      '1. שמרו על עומק עקבי',
      '2) נשימה לפני ירידה',
      'המלצה לאימון:',
      'שורה רגילה עם **הדגשה**',
    ].join('\n');

    const blocks = parseCoachMessageBlocks(raw);
    expect(blocks).toHaveLength(3);
    expect(blocks[0]).toEqual({
      heading: 'נקודת תשומת לב',
      tone: 'warn',
      items: [{ kind: 'bullet', text: 'הפחיתו 10% משקל בסקוואט' }],
    });
    expect(blocks[1]).toEqual({
      heading: 'ניתוח טכניקה מהמצלמה',
      tone: 'readiness',
      items: [
        { kind: 'step', num: '1', text: 'שמרו על עומק עקבי' },
        { kind: 'step', num: '2', text: 'נשימה לפני ירידה' },
      ],
    });
    expect(blocks[2]).toEqual({
      heading: 'המלצה לאימון',
      tone: 'accent',
      items: [{ kind: 'text', text: 'שורה רגילה עם הדגשה' }],
    });
  });
});

describe('debriefShared — reducer and helpers', () => {
  it('transitions cleanly through streaming, chunking, done, error, and reset', () => {
    const initial = createInitialDebriefState<string>(null);
    expect(initial.phase).toBe('idle');

    const streaming = debriefReducer(initial, { type: 'START_STREAM' });
    expect(streaming.phase).toBe('streaming');
    expect(streaming.streamedText).toBe('');

    const chunked = debriefReducer(streaming, { type: 'CHUNK', text: 'שלום' });
    expect(chunked.streamedText).toBe('שלום');

    const done = debriefReducer(chunked, { type: 'DONE', result: 'תשובה מלאה' });
    expect(done.phase).toBe('done');
    expect(done.result).toBe('תשובה מלאה');

    const reset = debriefReducer(done, { type: 'RESET', cached: null });
    expect(reset).toEqual(initial);
  });

  it('strips markdown syntax and detects abort-like errors', () => {
    expect(stripMarkdownLine('### **כותרת** __בדיקה__')).toBe('כותרת בדיקה');

    const ac = new AbortController();
    expect(isAbortLike(new Error('network'), ac.signal)).toBe(false);
    expect(isAbortLike(new AIError('cancelled', 'cancelled'), ac.signal)).toBe(true);
    ac.abort();
    expect(isAbortLike(new Error('network'), ac.signal)).toBe(true);
  });
});

describe('builderHelpers — muscle readiness and reducer', () => {
  it('prioritizes neglected then fresh muscles and skips fatigued or tight muscles', () => {
    const load = {
      muscles: [
        { muscle: 'Chest', status: 'fatigued', isTight: false },
        { muscle: 'Back', status: 'neglected', isTight: false },
        { muscle: 'Legs', status: 'fresh', isTight: true },
        { muscle: 'Shoulders', status: 'fresh', isTight: false },
      ],
    } as unknown as TrainingLoadResult;

    const statuses = summarizeMuscleStatuses(load);
    expect(statuses.Chest?.status).toBe('fatigued');
    expect(statuses.Legs?.isTight).toBe(true);

    const suggested = pickSuggestedMuscles(statuses);
    expect(suggested[0]).toBe('Back');
    expect(suggested[1]).toBe('Shoulders');
    expect(suggested).not.toContain('Chest');
    expect(suggested).not.toContain('Legs');
  });

  it('keeps at least one target muscle selected and infers initial goal', () => {
    expect(inferInitialGoal({ primaryGoal: 'strength' } as never)).toBe('strength');
    expect(inferInitialGoal({ primaryGoal: 'weight_loss' } as never)).toBe('fat_loss');

    let state = createInitialBuilderState();
    state = { ...state, targetMuscles: ['Chest'] };
    const unchanged = builderReducer(state, { type: 'TOGGLE_MUSCLE', key: 'Chest' });
    expect(unchanged.targetMuscles).toEqual(['Chest']);

    const added = builderReducer(state, { type: 'TOGGLE_MUSCLE', key: 'Back' });
    expect(added.targetMuscles).toEqual(['Chest', 'Back']);
  });
});
