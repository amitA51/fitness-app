import { act, fireEvent, render, screen } from '@testing-library/react';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FormEvent } from '../../../services/formCheck/analyser';
import { FRAMING_READINGS } from '../../../services/formCheck/framing';
import { readFormCheckHistory } from '../../../services/formCheck/history';
import { readFormCheckPrefs } from '../../../services/formCheck/prefs';
import type { RecordedClip } from '../../../services/formCheck/recorder';
import { RULE, type RuleId } from '../../../services/formCheck/rules';
import type { CoachCallbacks, LiveTelemetry } from '../../../services/formCheck/session';
import type { RestControls } from '../../workout/core/WorkoutContext';
import { CameraRest } from '../CameraRest';
import { LiveCameraPanel } from '../LiveCameraPanel';
import { formatRest, restSecondsLeft } from '../cameraRestUtils';
import {
  AUTO_SAVE_MS,
  type LiveTelemetryV4,
  RESUME_MS,
  nextExerciseLine,
} from '../liveCameraUtils';

// A fake camera: the test plays the analyser's events through the callbacks.
const coach = vi.hoisted(() => ({
  callbacks: null as CoachCallbacks | null,
  lastOpts: null as Record<string, unknown> | null,
  said: [] as string[],
  finishSet: vi.fn(() => null),
  switchKind: vi.fn(),
  flipCamera: vi.fn(async (_rear: boolean) => undefined),
  setVisuals: vi.fn(),
  stop: vi.fn(),
}));

const recorderMock = vi.hoisted(() => ({
  supported: false,
  nextClip: null as RecordedClip | null,
  instances: [] as Array<{
    isRecording: boolean;
    start: Mock<[], boolean>;
    stop: Mock<[], Promise<RecordedClip | null>>;
    dispose: Mock<[], void>;
  }>,
}));

vi.mock('../../../services/formCheck/recorder', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/formCheck/recorder')>()),
  isRecordingSupported: () => recorderMock.supported,
  createSetRecorder: vi.fn(() => {
    const inst = {
      isRecording: false,
      start: vi.fn(() => {
        inst.isRecording = true;
        return true;
      }),
      stop: vi.fn(async () => {
        inst.isRecording = false;
        return recorderMock.nextClip;
      }),
      dispose: vi.fn(() => {
        inst.isRecording = false;
      }),
    };
    recorderMock.instances.push(inst);
    return inst;
  }),
}));

vi.mock('../../../services/formCheck/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/formCheck/session')>()),
  startLiveCoach: vi.fn(async (opts: { callbacks?: CoachCallbacks } & Record<string, unknown>) => {
    coach.callbacks = opts.callbacks ?? null;
    coach.lastOpts = opts;
    return {
      voice: {
        mode: 'cue',
        hear: () => undefined,
        say: (text: string) => coach.said.push(text),
      },
      reps: 0,
      finishSet: coach.finishSet,
      switchKind: coach.switchKind,
      flipCamera: coach.flipCamera,
      setVisuals: coach.setVisuals,
      stop: coach.stop,
    };
  }),
}));

const rep = (n: number, startedAt: number, faults: RuleId[] = []): FormEvent => ({
  type: 'rep',
  n,
  faults,
  detail: '',
  startedAt,
  durationMs: 1500,
  unclear: false,
  judged: true,
});
const setEnd = (reps: number): FormEvent => ({
  type: 'set',
  mode: 'reps',
  reps,
  faults: Array.from({ length: reps }, () => []),
  text: `${reps} חזרות, כולן טובות`,
});

function emit(...events: FormEvent[]) {
  act(() => {
    for (const e of events) coach.callbacks?.onEvent?.(e);
  });
}

function restControls(endInS: number | null, appSpeaks = false): RestControls {
  return {
    rest: {
      active: endInS != null,
      endTime: endInS == null ? null : Date.now() + endInS * 1000,
      totalTime: 90,
      timeLeft: endInS ?? 0,
    },
    isPaused: false,
    appSpeaks,
    skip: vi.fn(),
    add: vi.fn(),
  };
}

async function openCamera(rest: RestControls | null = restControls(null)) {
  const onCount = vi.fn();
  const onCompleteSet = vi.fn();
  render(
    <LiveCameraPanel
      exerciseName="סקוואט"
      kind="squat"
      canLog
      onCount={onCount}
      onCompleteSet={onCompleteSet}
      onClose={() => undefined}
      rest={rest}
    />
  );
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: /להפעיל מצלמה/ }));
  });
  return { onCount, onCompleteSet };
}

describe('live camera — the set ends by itself', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    coach.callbacks = null;
    coach.said = [];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('saves the set and starts the rest a few seconds after the camera sees it end', async () => {
    const rest = restControls(null);
    const { onCount, onCompleteSet } = await openCamera(rest);
    // The last rep ended ~15 s ago (the camera waits a while to be sure).
    const t0 = performance.now() - 20500;
    emit(rep(1, t0), rep(2, t0 + 2000), rep(3, t0 + 4000), setEnd(3));
    expect(onCount).toHaveBeenLastCalledWith(3);
    expect(screen.getByRole('button', { name: 'עוד לא סיימתי' })).toBeTruthy();
    expect(onCompleteSet).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(AUTO_SAVE_MS);
    });
    expect(onCompleteSet).toHaveBeenCalledTimes(1);
    // The rest really began at the last rep, not when the camera was sure.
    const taken = (rest.add as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as number;
    expect(taken).toBeLessThanOrEqual(-14);
    expect(taken).toBeGreaterThanOrEqual(-16);
  });

  it('"not finished yet" keeps the count and carries on with the same set', async () => {
    const { onCount, onCompleteSet } = await openCamera();
    emit(rep(1, 0), rep(2, 2000), rep(3, 4000), setEnd(3));
    fireEvent.click(screen.getByRole('button', { name: 'עוד לא סיימתי' }));
    act(() => {
      vi.advanceTimersByTime(AUTO_SAVE_MS * 2);
    });
    expect(onCompleteSet).not.toHaveBeenCalled();
    // Two more reps after the pause: the set has five.
    emit(rep(1, 20000), rep(2, 22000), setEnd(2));
    expect(onCount).toHaveBeenLastCalledWith(5);
  });

  it('"not finished yet", then "finish set" with no new reps, saves the count so far', async () => {
    const { onCount, onCompleteSet } = await openCamera();
    emit(rep(1, 0), rep(2, 2000), rep(3, 4000), setEnd(3));
    fireEvent.click(screen.getByRole('button', { name: 'עוד לא סיימתי' }));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    fireEvent.click(screen.getByRole('button', { name: /סיום סט/ }));
    expect(onCount).toHaveBeenLastCalledWith(3);
    expect(onCompleteSet).toHaveBeenCalledTimes(1);
  });

  it('never saves one or two reps by itself (a sip of water looks like a curl)', async () => {
    const { onCount, onCompleteSet } = await openCamera();
    emit(rep(1, 0), rep(2, 2000), setEnd(2));
    act(() => {
      vi.advanceTimersByTime(AUTO_SAVE_MS * 2);
    });
    expect(onCount).not.toHaveBeenCalled();
    expect(onCompleteSet).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('לא נשמר');
    // It was a (heavy) set after all: one tap saves it.
    fireEvent.click(screen.getByRole('button', { name: /סיום סט/ }));
    expect(onCount).toHaveBeenLastCalledWith(2);
    expect(onCompleteSet).toHaveBeenCalledTimes(1);
  });

  it('drops a couple of stray reps once a real set starts long after', async () => {
    const now = vi.spyOn(performance, 'now');
    try {
      const { onCount, onCompleteSet } = await openCamera();
      now.mockReturnValue(1000);
      emit(rep(1, 0), setEnd(1));
      now.mockReturnValue(1000 + RESUME_MS + 60000);
      emit(rep(1, 60000), rep(2, 62000), rep(3, 64000), setEnd(3));
      expect(onCount).toHaveBeenLastCalledWith(3);
      expect(onCompleteSet).not.toHaveBeenCalled();
    } finally {
      now.mockRestore();
    }
  });

  it('a rep during the countdown means it was only a pause', async () => {
    const { onCompleteSet } = await openCamera();
    emit(rep(1, 0), rep(2, 2000), rep(3, 4000), setEnd(3));
    emit(rep(1, 9000));
    act(() => {
      vi.advanceTimersByTime(AUTO_SAVE_MS * 2);
    });
    expect(onCompleteSet).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'עוד לא סיימתי' })).toBeNull();
  });

  it('with "finish by tap" chosen, only writes the count', async () => {
    localStorage.setItem('form_check_prefs_v1', JSON.stringify({ autoFinish: false }));
    const { onCount, onCompleteSet } = await openCamera();
    emit(rep(1, 0), rep(2, 2000), rep(3, 4000), setEnd(3));
    act(() => {
      vi.advanceTimersByTime(AUTO_SAVE_MS * 2);
    });
    expect(onCount).toHaveBeenLastCalledWith(3);
    expect(onCompleteSet).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /סיום סט/ }));
    expect(onCompleteSet).toHaveBeenCalledTimes(1);
  });

  it('with "finish by tap", a set left unsaved is saved (without a rest) when the next starts', async () => {
    localStorage.setItem('form_check_prefs_v1', JSON.stringify({ autoFinish: false }));
    const now = vi.spyOn(performance, 'now');
    try {
      const rest = restControls(null);
      const { onCount, onCompleteSet } = await openCamera(rest);
      now.mockReturnValue(1000);
      emit(rep(1, 0), rep(2, 2000), rep(3, 4000), setEnd(3));
      // Two minutes later, the next set: it starts from one, not from four.
      now.mockReturnValue(121000);
      emit(rep(1, 120000));
      expect(onCompleteSet).toHaveBeenCalledTimes(1);
      expect(rest.skip).toHaveBeenCalled();
      emit(rep(2, 122000), rep(3, 124000), setEnd(3));
      expect(onCount).toHaveBeenLastCalledWith(3);
    } finally {
      now.mockRestore();
    }
  });
});

describe('camera rest timer', () => {
  beforeEach(() => {
    coach.said = [];
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('formats and reads the remaining time, frozen while paused', () => {
    expect(formatRest(75)).toBe('1:15');
    expect(formatRest(9.2)).toBe('0:10');
    const now = Date.now();
    expect(
      restSecondsLeft({ active: true, endTime: now + 30000, totalTime: 90, timeLeft: 30 }, now)
    ).toBe(30);
    expect(
      restSecondsLeft({ active: true, endTime: -12000, totalTime: 90, timeLeft: 12 }, now)
    ).toBe(12);
    expect(restSecondsLeft({ active: false, endTime: null, totalTime: 0, timeLeft: 0 }, now)).toBe(
      0
    );
  });

  it('counts down big, says when ten seconds are left and when rest is over', () => {
    const controls = restControls(12);
    const said: string[] = [];
    render(<CameraRest controls={controls} say={(t) => said.push(t)} />);
    expect(screen.getByRole('timer').textContent).toBe('0:12');
    act(() => {
      vi.advanceTimersByTime(2500);
    });
    expect(said).toEqual(['עוד עשר שניות']);
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(said).toEqual(['עוד עשר שניות', 'המנוחה נגמרה. לסט הבא']);
    expect(screen.queryByRole('timer')).toBeNull();
  });

  it('says the rest is over even when the workout timer switches it off first', () => {
    const controls = restControls(12);
    const said: string[] = [];
    const view = render(<CameraRest controls={controls} say={(t) => said.push(t)} />);
    act(() => {
      vi.advanceTimersByTime(11900);
    });
    const off = { ...controls, rest: { ...controls.rest, active: false } };
    view.rerender(<CameraRest controls={off} say={(t) => said.push(t)} />);
    expect(said).toEqual(['עוד עשר שניות', 'המנוחה נגמרה. לסט הבא']);
  });

  it('says nothing more when the rest is skipped', () => {
    const controls = restControls(60);
    const said: string[] = [];
    const view = render(<CameraRest controls={controls} say={(t) => said.push(t)} />);
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    const off = { ...controls, rest: { ...controls.rest, active: false } };
    view.rerender(<CameraRest controls={off} say={(t) => said.push(t)} />);
    expect(said).toEqual([]);
  });

  it('adds time and skips', () => {
    const controls = restControls(60);
    render(<CameraRest controls={controls} />);
    fireEvent.click(screen.getByRole('button', { name: 'להוסיף 15 שניות מנוחה' }));
    expect(controls.add).toHaveBeenCalledWith(15);
    fireEvent.click(screen.getByRole('button', { name: 'לדלג על המנוחה' }));
    expect(controls.skip).toHaveBeenCalled();
  });

  it('shows the rest on the camera screen between sets', async () => {
    vi.useRealTimers();
    await openCamera(restControls(45));
    expect(screen.getByRole('timer').textContent).toBe('0:45');
  });

  it('speaks the rest itself only when the workout countdown is silent', async () => {
    await openCamera(restControls(10.4));
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(coach.said).toContain('עוד עשר שניות');
  });

  it('stays quiet when the workout countdown already speaks', async () => {
    await openCamera(restControls(10.4, true));
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByRole('timer')).toBeTruthy();
    expect(coach.said).not.toContain('עוד עשר שניות');
  });
});

describe('the camera follows the workout', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    localStorage.clear();
    coach.callbacks = null;
    coach.said = [];
    coach.switchKind.mockClear();
    coach.stop.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  type Props = Parameters<typeof LiveCameraPanel>[0];
  async function film(props: Partial<Props> = {}) {
    const onCount = vi.fn();
    const onCompleteSet = vi.fn();
    const base: Props = {
      exerciseId: 'ex-1',
      setIndex: 0,
      exerciseName: 'סקוואט',
      kind: 'squat',
      canLog: true,
      onCount,
      onCompleteSet,
      onClose: () => undefined,
      ...props,
    };
    const view = render(<LiveCameraPanel {...base} />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /להפעיל מצלמה/ }));
    });
    const moveTo = (next: Partial<Props>) => view.rerender(<LiveCameraPanel {...base} {...next} />);
    return { onCount, onCompleteSet, moveTo };
  }

  it('moves on to the next exercise without closing the camera', async () => {
    const { onCompleteSet, moveTo } = await film();
    emit(rep(1, 0), rep(2, 2000), rep(3, 4000), setEnd(3));
    act(() => {
      vi.advanceTimersByTime(AUTO_SAVE_MS);
    });
    expect(onCompleteSet).toHaveBeenCalledTimes(1);
    // The saved set moved the workout on to the next exercise.
    moveTo({ exerciseId: 'ex-2', exerciseName: 'לחיצת חזה', kind: 'bench' });
    expect(coach.stop).not.toHaveBeenCalled();
    expect(coach.switchKind).toHaveBeenCalledWith('bench');
    const line = nextExerciseLine('לחיצת חזה', 'bench');
    expect(coach.said).toContain(line);
    expect(screen.getByText(line)).toBeTruthy();
    // Its reps are logged under its own name.
    emit(rep(1, 30000), rep(2, 32000), rep(3, 34000), setEnd(3));
    expect(readFormCheckHistory()[0]?.exercise).toBe('לחיצת חזה');
  });

  it('keeps which set of the workout each check was, warm-ups marked', async () => {
    const { moveTo } = await film({ setNumber: 0, warmup: true });
    emit(rep(1, 0), rep(2, 2000), rep(3, 4000), setEnd(3));
    act(() => {
      vi.advanceTimersByTime(AUTO_SAVE_MS);
    });
    moveTo({ setIndex: 1, setNumber: 1, warmup: false });
    emit(rep(1, 30000), rep(2, 32000), rep(3, 34000), setEnd(3));
    const [working, warm] = readFormCheckHistory();
    expect(warm).toMatchObject({ warmup: true });
    expect(warm?.set).toBeUndefined();
    expect(working).toMatchObject({ set: 1 });
    expect(working?.warmup).toBeUndefined();
  });

  it('drops a count nobody saved when the trainee picks another exercise', async () => {
    const { onCompleteSet, moveTo } = await film();
    emit(rep(1, 0), rep(2, 2000), rep(3, 4000), setEnd(3));
    moveTo({ exerciseId: 'ex-2', exerciseName: 'חתירה', kind: 'row' });
    act(() => {
      vi.advanceTimersByTime(AUTO_SAVE_MS * 2);
    });
    // The countdown belonged to the squat: it must not finish the row's set.
    expect(onCompleteSet).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'עוד לא סיימתי' })).toBeNull();
  });

  it('for an exercise it cannot count, "finish set" checks the set off as it is', async () => {
    const { onCount, onCompleteSet, moveTo } = await film();
    moveTo({ exerciseId: 'ex-2', exerciseName: 'פרפר במכונה', kind: null });
    expect(coach.switchKind).toHaveBeenCalledWith(null);
    expect(screen.getByText(nextExerciseLine('פרפר במכונה', null))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /סיום סט/ }));
    expect(onCompleteSet).toHaveBeenCalledTimes(1);
    expect(onCount).not.toHaveBeenCalled();
  });

  it('once every set is done, offers the next exercise', async () => {
    const onNext = vi.fn();
    await film({ canLog: false, onNext });
    fireEvent.click(screen.getByRole('button', { name: /לתרגיל הבא/ }));
    expect(onNext).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /סיום סט/ })).toBeNull();
  });

  it('a set finished outside the camera during the countdown is not saved again into the next set', async () => {
    const { onCount, onCompleteSet, moveTo } = await film();
    emit(rep(1, 0), rep(2, 2000), rep(3, 4000), setEnd(3));
    expect(onCount).toHaveBeenCalledTimes(1);
    // Finished from the workout screen (a keyboard shortcut): the next set is up.
    moveTo({ setIndex: 1 });
    act(() => {
      vi.advanceTimersByTime(AUTO_SAVE_MS * 2);
    });
    expect(onCompleteSet).not.toHaveBeenCalled();
    expect(onCount).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'עוד לא סיימתי' })).toBeNull();
  });

  it('an extra set after the last one says it was not logged', async () => {
    const { onCount } = await film({ canLog: false, onNext: vi.fn() });
    emit(rep(1, 0), rep(2, 2000), rep(3, 4000), setEnd(3));
    expect(onCount).not.toHaveBeenCalled();
    expect(screen.getByText(/כל הסטים של התרגיל כבר הושלמו — לא נרשם/)).toBeTruthy();
  });

  it('watches the new exercise if the workout moved on while the camera was opening', async () => {
    const props = {
      exerciseName: 'סקוואט',
      canLog: true,
      onCount: vi.fn(),
      onCompleteSet: vi.fn(),
      onClose: () => undefined,
    };
    const view = render(<LiveCameraPanel {...props} exerciseId="ex-1" kind="squat" />);
    fireEvent.click(screen.getByRole('button', { name: /להפעיל מצלמה/ }));
    view.rerender(<LiveCameraPanel {...props} exerciseId="ex-2" kind="bench" />);
    await act(async () => {});
    expect(coach.switchKind).toHaveBeenCalledWith('bench');
  });

  it('before filming, just shows the new exercise', async () => {
    const view = render(
      <LiveCameraPanel
        exerciseId="ex-1"
        exerciseName="סקוואט"
        kind="squat"
        canLog
        onCount={vi.fn()}
        onCompleteSet={vi.fn()}
        onClose={() => undefined}
      />
    );
    view.rerender(
      <LiveCameraPanel
        exerciseId="ex-2"
        exerciseName="פרפר במכונה"
        kind={null}
        canLog
        onCount={vi.fn()}
        onCompleteSet={vi.fn()}
        onClose={() => undefined}
      />
    );
    expect(coach.switchKind).not.toHaveBeenCalled();
    expect(screen.getByText('את התרגיל הזה המצלמה לא סופרת')).toBeTruthy();
  });
});

describe('flagship live HUD, ExerciseFormGuide, camera flip & local replay', () => {
  beforeEach(() => {
    localStorage.clear();
    coach.callbacks = null;
    coach.lastOpts = null;
    coach.said = [];
    coach.switchKind.mockClear();
    coach.flipCamera.mockClear();
    coach.setVisuals.mockClear();
    coach.stop.mockClear();
    recorderMock.supported = false;
    recorderMock.nextClip = null;
    recorderMock.instances = [];
  });

  function makeClip(url: string): RecordedClip {
    return {
      blob: new Blob(['video'], { type: 'video/webm' }),
      url,
      mimeType: 'video/webm',
      durationMs: 12_000,
      download: vi.fn(),
    };
  }

  it('shows the animated ExerciseFormGuide inside an uncluttered studio stage and expands full steps on demand', () => {
    render(
      <LiveCameraPanel
        exerciseName="סקוואט"
        kind="squat"
        canLog
        onCount={vi.fn()}
        onCompleteSet={vi.fn()}
        onClose={vi.fn()}
      />
    );

    // Compact ExerciseFormGuide renders inside the optical viewfinder frame before camera starts.
    expect(screen.getByRole('img', { name: 'הדגמת תנועה של סקוואט' })).toBeTruthy();
    expect(document.querySelector('.fc-studio-corners')).not.toBeNull();
    expect(screen.getByText('מהצד או מלפנים')).toBeTruthy();
    expect(screen.getByText('גוף מלא')).toBeTruthy();
    // Privacy paragraph & advanced toggles stay tucked inside the settings drawer so stage stays clean.
    expect(screen.queryByText(/הווידאו נשאר בטלפון/)).toBeNull();
    expect(screen.queryByText('איך לבצע נכון')).toBeNull();

    // Expanding shows the 3-step checklist and common faults checked by the camera.
    const toggle = screen.getByRole('button', { name: 'איך לבצע ומה המצלמה בודקת' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(screen.getByText('איך לבצע נכון')).toBeTruthy();
    expect(screen.getByText('מה המצלמה בודקת')).toBeTruthy();

    // Collapsing returns to compact setup guide.
    const collapse = screen.getByRole('button', { name: 'הסתרת ההוראות המלאות' });
    expect(collapse.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(collapse);
    expect(screen.queryByText('איך לבצע נכון')).toBeNull();
  });

  it('renders FormCheckHudBar and PiP guide while running, updates telemetry, and toggles PiP', async () => {
    await openCamera();

    expect(coach.lastOpts).toMatchObject({ showSkeleton: true, showAngles: true });
    expect(screen.getByRole('toolbar', { name: 'בקרת מצלמת טכניקה' })).toBeTruthy();
    expect(screen.getByRole('complementary', { name: 'הדגמת תנועה: סקוואט' })).toBeTruthy();

    // Live telemetry updates the HUD angle and view pills.
    const telemetry: LiveTelemetry = {
      depth: 0.85,
      peakDepth: 1.05,
      primaryAngleDeg: 94,
      primaryJointHe: 'ברך',
      activeFaults: [],
      view: 'side',
      framingReady: true,
      rear: false,
    };
    act(() => {
      coach.callbacks?.onTelemetry?.(telemetry);
    });
    expect(screen.getByText('צד')).toBeTruthy();
    expect(screen.getByText('94°')).toBeTruthy();

    // Closing PiP removes it and updates prefs; HUD Layers toggle brings it back.
    fireEvent.click(screen.getByRole('button', { name: 'סגירת תצוגת ההדגמה' }));
    expect(screen.queryByRole('complementary', { name: 'הדגמת תנועה: סקוואט' })).toBeNull();
    expect(readFormCheckPrefs().showDemoPip).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'שכבות תצוגה' }));
    fireEvent.click(screen.getByRole('button', { name: 'הצגת הדגמת התרגיל' }));
    expect(screen.getByRole('complementary', { name: 'הדגמת תנועה: סקוואט' })).toBeTruthy();
    expect(readFormCheckPrefs().showDemoPip).toBe(true);

    // Compact 1-tap voice cycle icon-pill in the live dock replaces the full-width voice segmented bar
    const liveVoiceBtn = screen.getByRole('button', { name: 'משוב קולי: ספירה והערות' });
    fireEvent.click(liveVoiceBtn);
    expect(screen.getByRole('button', { name: 'משוב קולי: רק ספירה' })).toBeTruthy();
    expect(readFormCheckPrefs().voice).toBe('count');
  });

  it('toggles joint angles live via setVisuals and persists preference', async () => {
    await openCamera();

    const anglesBtn = screen.getByRole('button', { name: 'הסתרת זוויות ושלד' });
    expect(anglesBtn.getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(anglesBtn);
    expect(coach.setVisuals).toHaveBeenCalledWith({ showAngles: false });
    expect(readFormCheckPrefs().showAngles).toBe(false);

    const showAgainBtn = screen.getByRole('button', { name: 'הצגת זוויות ושלד' });
    expect(showAgainBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(showAgainBtn);
    expect(coach.setVisuals).toHaveBeenCalledWith({ showAngles: true });
    expect(readFormCheckPrefs().showAngles).toBe(true);
  });

  it('toggles target posture ghost live via layers tray and persists opt-in preference', async () => {
    await openCamera();

    expect(coach.lastOpts).toMatchObject({ showGhost: false });
    fireEvent.click(screen.getByRole('button', { name: 'שכבות תצוגה' }));
    const ghostBtn = screen.getByRole('button', { name: 'הצגת קווי יעד לתנוחה' });
    expect(ghostBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(ghostBtn);
    expect(coach.setVisuals).toHaveBeenCalledWith({ showGhost: true });
    expect(readFormCheckPrefs().showGhost).toBe(true);

    const hideGhostBtn = screen.getByRole('button', { name: 'הסתרת קווי יעד לתנוחה' });
    expect(hideGhostBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(hideGhostBtn);
    expect(coach.setVisuals).toHaveBeenCalledWith({ showGhost: false });
    expect(readFormCheckPrefs().showGhost).toBe(false);
  });

  it('toggles live Bar Path overlay via layers tray, persists pref, and renders smart framing pill', async () => {
    await openCamera();

    expect(coach.lastOpts).toMatchObject({ showBarPath: false });
    fireEvent.click(screen.getByRole('button', { name: 'שכבות תצוגה' }));
    const barPathBtn = screen.getByRole('button', { name: 'הצגת מסלול התנועה' });
    expect(barPathBtn.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(barPathBtn);
    expect(coach.setVisuals).toHaveBeenCalledWith({ showBarPath: true });
    expect(readFormCheckPrefs().showBarPath).toBe(true);

    const hideBarPathBtn = screen.getByRole('button', { name: 'הסתרת מסלול התנועה' });
    expect(hideBarPathBtn.getAttribute('aria-pressed')).toBe('true');

    // Live smart framing pill transitions from amber too_close to mint optimal
    act(() => {
      coach.callbacks?.onTelemetry?.({
        depth: null,
        peakDepth: null,
        primaryAngleDeg: null,
        primaryJointHe: 'ברך',
        activeFaults: [],
        view: 'side',
        framingReady: false,
        rear: false,
        framing: FRAMING_READINGS.too_close,
      });
    });
    expect(screen.getByText('התרחקו צעד אחורה')).toBeTruthy();

    act(() => {
      coach.callbacks?.onTelemetry?.({
        depth: null,
        peakDepth: null,
        primaryAngleDeg: null,
        primaryJointHe: 'ברך',
        activeFaults: [],
        view: 'side',
        framingReady: false,
        rear: false,
        framing: FRAMING_READINGS.optimal,
      });
    });
    expect(screen.getByText('מיקום מושלם')).toBeTruthy();
  });

  it('flips camera mid-session via flipCamera, saves rear pref, and keeps set rep count intact', async () => {
    await openCamera();

    emit(rep(1, 0), rep(2, 2000));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'מעבר למצלמה אחורית' }));
    });
    expect(coach.flipCamera).toHaveBeenCalledWith(true);
    expect(readFormCheckPrefs().rear).toBe(true);
    // In-progress reps stay intact across the camera flip.
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'מעבר למצלמה קדמית' })).toBeTruthy();
  });

  it('records a local clip, opens SetReplaySheet with AI coach handoff, and disposes on replace & unmount', async () => {
    recorderMock.supported = true;
    const clip1 = makeClip('blob:https://sparkos.local/clip-1');
    const clip2 = makeClip('blob:https://sparkos.local/clip-2');
    recorderMock.nextClip = clip1;

    const onAskCoach = vi.fn();
    const { unmount } = render(
      <LiveCameraPanel
        exerciseName="סקוואט"
        kind="squat"
        canLog
        onCount={vi.fn()}
        onCompleteSet={vi.fn()}
        onClose={vi.fn()}
        onAskCoach={onAskCoach}
      />
    );
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /להפעיל מצלמה/ }));
    });

    // Start recording and perform reps.
    fireEvent.click(screen.getByRole('button', { name: 'הקלטת הסט' }));
    expect(recorderMock.instances).toHaveLength(1);
    expect(recorderMock.instances[0]?.start).toHaveBeenCalledTimes(1);

    emit(rep(1, 0), rep(2, 2000));

    // Stop recording -> Replay button appears in the control strip.
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'עצירת הקלטת הסט' }));
    });
    expect(screen.getByRole('button', { name: /צפייה ב־Replay/ })).toBeTruthy();
    expect(recorderMock.instances[0]?.dispose).not.toHaveBeenCalled();

    // Recording a second clip and finishing the set stops recording and disposes the first clip.
    recorderMock.nextClip = clip2;
    fireEvent.click(screen.getByRole('button', { name: 'הקלטת הסט' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /סיום סט/ }));
    });
    expect(recorderMock.instances[1]?.stop).toHaveBeenCalledTimes(1);
    expect(recorderMock.instances[0]?.dispose).toHaveBeenCalledTimes(1);

    // Opening Replay displays SetReplaySheet and forwards Ask Coach cleanly.
    const replayBtn = screen.getByRole('button', { name: /צפייה ב־Replay/ });
    fireEvent.click(replayBtn);
    expect(screen.getByRole('dialog', { name: 'צפייה חוזרת בסט: סקוואט' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'שאלו את המאמן' }));
    expect(onAskCoach).toHaveBeenCalledWith(expect.stringContaining('ניתוח סט — סקוואט'));

    // Unmounting always disposes every recorder cleanly.
    unmount();
    expect(recorderMock.instances[1]?.dispose).toHaveBeenCalledTimes(1);
  });

  it('shows compact partial-body cue, at most 2 status pills, settings drawer toggles, and 3-2-1 countdown overlay', async () => {
    render(
      <LiveCameraPanel
        exerciseName="לחיצת חזה בשיפוע חיובי עם משקולות יד"
        kind="bench"
        canLog
        onCount={vi.fn()}
        onCompleteSet={vi.fn()}
        onClose={vi.fn()}
      />
    );

    // Compact partial-body reassurance inside placement caption for upper-body bench press
    expect(screen.getByText('פלג עליון מספיק')).toBeTruthy();

    // Detected variation modifier pills (capped at 2) & custom cue
    expect(screen.getByText('שיפוע חיובי')).toBeTruthy();
    expect(screen.getByText('משקולות יד')).toBeTruthy();
    expect(document.querySelectorAll('.fc-studio-status-pill').length).toBeLessThanOrEqual(2);
    expect(screen.getByText(/לצלם מהצד כדי לראות את זווית המרפקים והשיפוע/)).toBeTruthy();

    // Power toggles and privacy footer live inside the frosted Camera Settings Drawer
    fireEvent.click(screen.getByRole('button', { name: 'הגדרות מצלמה' }));
    expect(screen.getByRole('region', { name: 'הגדרות מצלמה' })).toBeTruthy();

    // Hands-free opt-in toggle
    const handsFreeBtn = screen.getByRole('button', { name: /התחלה אוטומטית/ });
    expect(handsFreeBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(handsFreeBtn);
    expect(handsFreeBtn.getAttribute('aria-pressed')).toBe('true');

    // High-precision pose model toggle (defaults to accurate = true; tapping switches to fast)
    const qualityBtn = screen.getByRole('button', {
      name: /דיוק גבוה \(זיהוי משופר עם משקולות\)/,
    });
    expect(qualityBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('24')).toBeTruthy();
    fireEvent.click(qualityBtn);
    expect(qualityBtn.getAttribute('aria-pressed')).toBe('false');
    expect(readFormCheckPrefs().poseQuality).toBe('fast');
    expect(screen.getByText('20')).toBeTruthy();
    expect(screen.getByText(/הווידאו נשאר בטלפון.*לא נשמר ולא נשלח/)).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /להפעיל מצלמה/ }));
    });
    expect(coach.lastOpts).toMatchObject({ handsFree: true, poseQuality: 'fast' });

    // Centered glass countdown overlay appears for 3, 2, 1 and clears on null
    const telemetry3: LiveTelemetryV4 = {
      depth: null,
      peakDepth: null,
      primaryAngleDeg: null,
      primaryJointHe: 'מרפק',
      activeFaults: [],
      view: 'side',
      framingReady: true,
      rear: false,
      handsFreeCountdownSec: 3,
    };
    act(() => {
      coach.callbacks?.onTelemetry?.(telemetry3);
    });
    expect(screen.getByText('מתחילים בעוד')).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();

    act(() => {
      coach.callbacks?.onTelemetry?.({ ...telemetry3, handsFreeCountdownSec: null });
    });
    expect(screen.queryByText('מתחילים בעוד')).toBeNull();
  });

  it('pairs rep faults with actionable fix drills inside SetReplaySheet', async () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    recorderMock.supported = true;
    recorderMock.nextClip = makeClip('blob:https://sparkos.local/fault-clip');

    try {
      render(
        <LiveCameraPanel
          exerciseName="סקוואט"
          kind="squat"
          canLog
          onCount={vi.fn()}
          onCompleteSet={vi.fn()}
          onClose={vi.fn()}
        />
      );
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /להפעיל מצלמה/ }));
      });

      fireEvent.click(screen.getByRole('button', { name: 'הקלטת הסט' }));
      emit(rep(1, 0), rep(2, 2000, ['depth']));

      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'עצירת הקלטת הסט' }));
      });
      fireEvent.click(screen.getByRole('button', { name: /צפייה ב־Replay/ }));

      // Top fault's fix drill renders for the faulted rep automatically
      expect(screen.getByText(/איך לתקן בסט הבא:/)).toBeTruthy();
      expect(screen.getByText(new RegExp(RULE.depth.fix))).toBeTruthy();

      // Selecting clean rep 1 hides the fault drill; selecting rep 2 brings it back
      fireEvent.click(screen.getByRole('button', { name: /חזרה 1/ }));
      expect(screen.queryByText(/איך לתקן בסט הבא:/)).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: /חזרה 2/ }));
      expect(screen.getByText(new RegExp(RULE.depth.fix))).toBeTruthy();
    } finally {
      playSpy.mockRestore();
    }
  });
});
