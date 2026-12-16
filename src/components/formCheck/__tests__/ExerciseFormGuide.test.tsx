import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXERCISE_GUIDES, STICK_JOINT_KEYS } from '../../../services/formCheck/exerciseGuides';
import { type FormRule, RULE, RULES } from '../../../services/formCheck/rules';
import type { RecordedRep } from '../../../services/formCheck/session';
import { ExerciseFormGuide } from '../ExerciseFormGuide';
import { FormCheckHudBar } from '../FormCheckHudBar';
import { type RecordedClip, SetReplaySheet } from '../SetReplaySheet';
import {
  type MistakeDemoSpec,
  fixTipForRule,
  getMistakeDemo,
  synthesizeMistakeDemo,
} from '../exerciseGuideKinematics';

const makeRep = (
  n: number,
  startAt: number,
  durationS: number,
  faults: RecordedRep['faults'] = [],
  extra: Partial<RecordedRep> = {}
): RecordedRep => ({
  n,
  startAt,
  at: startAt + durationS,
  durationS,
  faults,
  detail: '',
  unclear: false,
  judged: true,
  ...extra,
});

afterEach(() => {
  document.documentElement.classList.remove('reduce-motion');
  vi.restoreAllMocks();
});

describe('ExerciseFormGuide', () => {
  it('renders full detail view with kinematic SVG, phase controls, phone placement, 3 steps, and RULE mistakes', () => {
    render(<ExerciseFormGuide kind="squat" mode="full" />);

    expect(screen.getByRole('heading', { name: 'סקוואט' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'הדגמת תנועה של סקוואט' })).toBeTruthy();
    // 3-step checklist
    expect(screen.getByText('איך לבצע נכון')).toBeTruthy();
    expect(screen.getByText(/לעמוד ברוחב כתפיים/)).toBeTruthy();
    // Phone placement (numerals isolated LTR inside RTL distance span)
    expect(screen.getByText('גובה מותניים')).toBeTruthy();
    const distDigits = screen.getByText('2–3');
    expect(distDigits.getAttribute('dir')).toBe('ltr');
    expect(distDigits.parentElement?.textContent).toBe('2–3 מ׳');
    // Mistake badges sourced from RULE
    expect(screen.getByText('מה המצלמה בודקת')).toBeTruthy();
    expect(screen.getByText('ברכיים קורסות פנימה')).toBeTruthy();
    expect(screen.getByText('ירידה לא מספיק עמוקה')).toBeTruthy();
    expect(screen.getByText('נטייה קדימה מוגזמת')).toBeTruthy();

    // Play/Pause toggle works
    const playPause = screen.getByRole('button', { name: 'השהיית ההדגמה' });
    expect(playPause.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(playPause);
    expect(screen.getByRole('button', { name: 'הפעלת ההדגמה' }).getAttribute('aria-pressed')).toBe(
      'false'
    );

    // 0.5x / 1x slow-motion toggle works
    const slowBtn = screen.getByRole('button', { name: 'הילוך איטי להדגמה' });
    expect(slowBtn.getAttribute('aria-pressed')).toBe('false');
    expect(slowBtn.textContent).toBe('1×');
    fireEvent.click(slowBtn);
    const normalBtn = screen.getByRole('button', { name: 'מהירות הדגמה רגילה' });
    expect(normalBtn.getAttribute('aria-pressed')).toBe('true');
    expect(normalBtn.textContent).toBe('0.5×');
  });

  it('respects useReducedMotion without auto-looping and lets user step through phases', () => {
    document.documentElement.classList.add('reduce-motion');
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame');

    render(<ExerciseFormGuide kind="pushup" mode="full" />);

    // Must not start a 60fps rAF animation loop under reduced motion.
    expect(rafSpy).not.toHaveBeenCalled();
    // Focus phase (bottom of push-up with 90° target) is selected initially.
    const lowPhaseBtn = screen.getByRole('button', { name: /חזה קרוב לרצפה/ });
    expect(lowPhaseBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByText('90°').length).toBeGreaterThanOrEqual(1);

    // Stepping to another phase updates selection immediately.
    const startPhaseBtn = screen.getByRole('button', { name: /עמדת מוצא/ });
    fireEvent.click(startPhaseBtn);
    expect(startPhaseBtn.getAttribute('aria-pressed')).toBe('true');
    expect(lowPhaseBtn.getAttribute('aria-pressed')).toBe('false');
  });

  it('renders compact setup mode without the long checklist/mistakes list', () => {
    render(<ExerciseFormGuide kind="rdl" mode="full" compact />);

    expect(screen.getByRole('img', { name: 'הדגמת תנועה של דדליפט רומני' })).toBeTruthy();
    expect(screen.getByText('קיפול מהירך ומוט צמוד לרגליים')).toBeTruthy();
    expect(screen.queryByText('איך לבצע נכון')).toBeNull();
    expect(screen.queryByText('מה המצלמה בודקת')).toBeNull();
  });

  it('omits duplicate title and muscle chips when hideHeader is true while keeping targetCue and figure', () => {
    render(<ExerciseFormGuide kind="squat" mode="full" hideHeader surface="card" />);

    expect(screen.queryByRole('heading', { name: 'סקוואט' })).toBeNull();
    expect(screen.queryByText('ארבע-ראשי')).toBeNull();
    expect(screen.getByText('ירך מתחת לקו הברך (90° ומטה)')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'הדגמת תנועה של סקוואט' })).toBeTruthy();
    expect(screen.getByText('איך לבצע נכון')).toBeTruthy();
  });

  it('renders PiP mini-guide with animated figure, phase label, and 44x44 close button', () => {
    const onClose = vi.fn();
    render(<ExerciseFormGuide kind="squat" mode="pip" onClose={onClose} />);

    expect(screen.getByRole('complementary', { name: 'הדגמת תנועה: סקוואט' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'הדגמת תנועה של סקוואט' })).toBeTruthy();
    const closeBtn = screen.getByRole('button', { name: 'סגירת תצוגת ההדגמה' });
    expect(closeBtn.style.width).toBe('44px');
    expect(closeBtn.style.height).toBe('44px');
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'טעות נפוצה' })).toBeNull();
  });

  it('toggles between Correct Form and Common Mistake with warn tone, callout, fix tips, and kind-change reset', () => {
    const { container, rerender } = render(<ExerciseFormGuide kind="squat" mode="full" />);

    const correctBtn = screen.getByRole('button', { name: 'ביצוע נכון' });
    const mistakeBtn = screen.getByRole('button', { name: 'טעות נפוצה' });
    expect(correctBtn.getAttribute('type')).toBe('button');
    expect(mistakeBtn.getAttribute('type')).toBe('button');
    expect(correctBtn.getAttribute('aria-pressed')).toBe('true');
    expect(mistakeBtn.getAttribute('aria-pressed')).toBe('false');
    expect(correctBtn.style.minHeight).toBe('44px');
    expect(mistakeBtn.style.minHeight).toBe('44px');

    // Actionable "איך לתקן" tips appear inline under "מה המצלמה בודקת"
    expect(screen.getAllByText(/איך לתקן:/).length).toBe(3);
    expect(screen.getByText(fixTipForRule('valgus'))).toBeTruthy();

    // Switch to Common Mistake view
    fireEvent.click(mistakeBtn);
    expect(correctBtn.getAttribute('aria-pressed')).toBe('false');
    expect(mistakeBtn.getAttribute('aria-pressed')).toBe('true');

    const svg = screen.getByRole('img', { name: 'הדגמת טעות נפוצה: סקוואט' });
    expect(svg.getAttribute('data-tone')).toBe('mistake');
    expect(screen.getByText(`תיקון: ${fixTipForRule('valgus')}`)).toBeTruthy();

    // Selecting the mistake focus phase renders the dashed amber attention halo
    fireEvent.click(screen.getByRole('button', { name: /נקודת הטעות/ }));
    expect(container.querySelector('[data-mistake-halo="true"]')).not.toBeNull();

    // Changing kind resets view mode cleanly back to "ביצוע נכון"
    rerender(<ExerciseFormGuide kind="pushup" mode="full" />);
    expect(screen.getByRole('button', { name: 'ביצוע נכון' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(screen.getByRole('button', { name: 'טעות נפוצה' }).getAttribute('aria-pressed')).toBe(
      'false'
    );
    expect(screen.getByRole('img', { name: 'הדגמת תנועה של שכיבות סמיכה' })).toBeTruthy();
  });

  it('jumps directly to the mistake focus keyframe with dashed warn halo under reduced motion', () => {
    document.documentElement.classList.add('reduce-motion');
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame');

    const { container } = render(<ExerciseFormGuide kind="pushup" mode="full" />);
    fireEvent.click(screen.getByRole('button', { name: 'טעות נפוצה' }));

    expect(rafSpy).not.toHaveBeenCalled();
    const mistakePhaseBtn = screen.getByRole('button', { name: /נקודת הטעות/ });
    expect(mistakePhaseBtn.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-mistake-halo="true"]')).not.toBeNull();
    expect(screen.getByText(`תיקון: ${fixTipForRule('sag')}`)).toBeTruthy();
  });
});

describe('exerciseGuideKinematics mistake synthesis & fix tips', () => {
  it('synthesizes valid, bounded, visibly distinct mistake demos for all exercise guides', () => {
    for (const guide of Object.values(EXERCISE_GUIDES)) {
      const demo = getMistakeDemo(guide);
      expect(demo, `missing mistakeDemo for ${guide.kind}`).not.toBeNull();
      if (!demo) continue;

      expect(demo.ruleId).toBe(guide.mistakes[0]);
      expect(demo.labelHe.length).toBeGreaterThan(0);
      expect(demo.phases.length).toBe(guide.phases.length);
      expect(demo.phases.some((p) => Boolean(p.focusJoint))).toBe(true);

      let maxDelta = 0;
      for (let i = 0; i < demo.phases.length; i++) {
        const mPhase = demo.phases[i]!;
        const cPhase = guide.phases[i]!;
        for (const key of STICK_JOINT_KEYS) {
          const mp = mPhase.joints[key];
          const cp = cPhase.joints[key];
          expect(Number.isFinite(mp.x)).toBe(true);
          expect(Number.isFinite(mp.y)).toBe(true);
          expect(mp.x).toBeGreaterThanOrEqual(4);
          expect(mp.x).toBeLessThanOrEqual(96);
          expect(mp.y).toBeGreaterThanOrEqual(4);
          expect(mp.y).toBeLessThanOrEqual(96);
          const d = Math.hypot(mp.x - cp.x, mp.y - cp.y);
          if (d > maxDelta) maxDelta = d;
        }
      }
      expect(maxDelta, `mistake pose too close to correct pose for ${guide.kind}`).toBeGreaterThan(
        2.5
      );
    }
  });

  it('prefers explicit guide.mistakeDemo when authored and applies biomechanical fault distortions', () => {
    const squat = EXERCISE_GUIDES.squat;
    const customSpec: MistakeDemoSpec = {
      ruleId: 'depth',
      labelHe: 'הדגמה מותאמת',
      phases: squat.phases,
    };
    const customGuide = { ...squat, mistakeDemo: customSpec };
    expect(getMistakeDemo(customGuide)).toBe(customSpec);

    // Sag drops hips visibly downward on plank
    const plankSag = synthesizeMistakeDemo(EXERCISE_GUIDES.plank, 'sag')!;
    expect(
      plankSag.phases[1]!.joints.hipL.y - EXERCISE_GUIDES.plank.phases[1]!.joints.hipL.y
    ).toBeGreaterThanOrEqual(9);

    // Pike lifts hips visibly upward on pushup
    const pushupPike = synthesizeMistakeDemo(EXERCISE_GUIDES.pushup, 'pike')!;
    expect(
      EXERCISE_GUIDES.pushup.phases[2]!.joints.hipL.y - pushupPike.phases[2]!.joints.hipL.y
    ).toBeGreaterThanOrEqual(9);

    // Depth attenuates squat displacement from phase 0 by ~50%
    const squatDepth = synthesizeMistakeDemo(squat, 'depth')!;
    const correctDrop = squat.phases[2]!.joints.hipL.y - squat.phases[0]!.joints.hipL.y;
    const mistakeDrop = squatDepth.phases[2]!.joints.hipL.y - squatDepth.phases[0]!.joints.hipL.y;
    expect(mistakeDrop / correctDrop).toBeCloseTo(0.5, 1);

    // Valgus pulls bilateral knees inward on jump squat
    const js = EXERCISE_GUIDES.jumpsquat;
    const jsValgus = synthesizeMistakeDemo(js, 'valgus')!;
    const correctSpan = Math.abs(js.phases[1]!.joints.kneeR.x - js.phases[1]!.joints.kneeL.x);
    const mistakeSpan = Math.abs(
      jsValgus.phases[1]!.joints.kneeR.x - jsValgus.phases[1]!.joints.kneeL.x
    );
    expect(mistakeSpan).toBeLessThan(correctSpan * 0.6);

    // Shrug elevates shoulders toward head on lateral raise
    const raise = EXERCISE_GUIDES.raise;
    const raiseShrug = synthesizeMistakeDemo(raise, 'shrug')!;
    expect(raiseShrug.phases[2]!.joints.shoulderR.y).toBeLessThan(
      raise.phases[2]!.joints.shoulderR.y - 3
    );

    // Bar drift pushes wrists and barLine forward on RDL
    const rdl = EXERCISE_GUIDES.rdl;
    const rdlBar = synthesizeMistakeDemo(rdl, 'bar')!;
    expect(rdlBar.phases[2]!.joints.wristL.x).toBeGreaterThan(rdl.phases[2]!.joints.wristL.x + 6);
    expect(rdlBar.phases[2]!.barLine!.x1).toBeGreaterThan(rdl.phases[2]!.barLine!.x1 + 6);
  });

  it('returns actionable Hebrew fix tip for every RULE entry', () => {
    for (const rule of RULES) {
      const tip = fixTipForRule(rule.id);
      const expected =
        (RULE[rule.id] as FormRule & { readonly fix?: string }).fix?.trim() || RULE[rule.id].why;
      expect(tip.length).toBeGreaterThan(0);
      expect(tip).toBe(expected);
    }
  });
});

describe('FormCheckHudBar', () => {
  it('displays view pill, live joint angle, live form score once reps are judged, and toggles', () => {
    const onToggleDemoPip = vi.fn();
    const onToggleAngles = vi.fn();
    const onFlipCamera = vi.fn();
    const onToggleRecord = vi.fn();

    render(
      <FormCheckHudBar
        view="side"
        framingReady
        kind="squat"
        primaryAngleDeg={92.4}
        reps={[makeRep(1, 0, 1.6), makeRep(2, 2.5, 1.6)]}
        showDemoPip
        onToggleDemoPip={onToggleDemoPip}
        showAngles={false}
        onToggleAngles={onToggleAngles}
        rearCamera={false}
        onFlipCamera={onFlipCamera}
        canRecord
        recording
        onToggleRecord={onToggleRecord}
      />
    );

    expect(screen.getByText('צד')).toBeTruthy();
    expect(screen.getByText('ברך')).toBeTruthy();
    expect(screen.getByText('92°')).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'שכבות תצוגה' }));
    const pipBtn = screen.getByRole('button', { name: 'הסתרת הדגמת התרגיל' });
    expect(pipBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(pipBtn);
    expect(onToggleDemoPip).toHaveBeenCalledTimes(1);

    const anglesBtn = screen.getByRole('button', { name: 'הצגת זוויות ושלד' });
    expect(anglesBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(anglesBtn);
    expect(onToggleAngles).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'מעבר למצלמה אחורית' }));
    expect(onFlipCamera).toHaveBeenCalledTimes(1);

    const recBtn = screen.getByRole('button', { name: 'עצירת הקלטת הסט' });
    expect(recBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(recBtn);
    expect(onToggleRecord).toHaveBeenCalledTimes(1);
  });

  it('shows 3D pill in count-only mode and hides form score & record button when unavailable', () => {
    render(
      <FormCheckHudBar
        view="slant"
        countOnly
        framingReady={false}
        reps={[makeRep(1, 0, 1.5, [], { judged: false })]}
        showDemoPip={false}
        onToggleDemoPip={vi.fn()}
        showAngles
        onToggleAngles={vi.fn()}
        onFlipCamera={vi.fn()}
        canRecord={false}
      />
    );

    expect(screen.getByText('3D')).toBeTruthy();
    expect(screen.queryByLabelText(/ציון טכניקה חי/)).toBeNull();
    expect(screen.queryByRole('button', { name: /הקלטת הסט/ })).toBeNull();
  });

  it('surfaces 3-bar signal strength, front-view symmetry badge, dark lighting warning, and ghost toggle', () => {
    const onToggleGhost = vi.fn();
    render(
      <FormCheckHudBar
        view="front"
        framingReady
        kind="squat"
        signalBars={3}
        symmetryPct={96}
        lighting={{ luma: 30, quality: 'dark', hintHe: 'תאורה חלשה — הפנו מקור אור' }}
        showDemoPip={false}
        onToggleDemoPip={vi.fn()}
        showGhost={false}
        onToggleGhost={onToggleGhost}
        showAngles
        onToggleAngles={vi.fn()}
        onFlipCamera={vi.fn()}
      />
    );

    expect(screen.getByLabelText('איכות זיהוי תנועה: 3 מתוך 3')).toBeTruthy();
    expect(screen.getByLabelText('סימטריה דו-צדדית: 96 אחוז')).toBeTruthy();
    expect(screen.getByText('96%')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('תאורה חלשה — הפנו מקור אור');

    fireEvent.click(screen.getByRole('button', { name: 'שכבות תצוגה' }));
    const ghostBtn = screen.getByRole('button', { name: 'הצגת קווי יעד לתנוחה' });
    expect(ghostBtn.getAttribute('aria-pressed')).toBe('false');
    expect(ghostBtn.parentElement?.style.flexWrap).toBe('nowrap');
    fireEvent.click(ghostBtn);
    expect(onToggleGhost).toHaveBeenCalledTimes(1);
  });
});

describe('SetReplaySheet', () => {
  it('renders video with playsInline, Form Score strip, rep-seek timeline, download, coach handoff, and privacy note', () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const download = vi.fn();
    const onAskCoach = vi.fn();
    const onClose = vi.fn();
    const clip: RecordedClip = {
      url: 'blob:https://sparkos.local/set-1',
      mimeType: 'video/mp4',
      durationMs: 14_000,
      download,
    };
    const reps: RecordedRep[] = [
      makeRep(1, 1.0, 1.5, []),
      makeRep(2, 4.2, 1.7, ['depth']),
      makeRep(3, 8.0, 2.1, []),
    ];

    render(
      <SetReplaySheet
        isOpen
        clip={clip}
        exerciseName="סקוואט | Back Squat"
        reps={reps}
        onClose={onClose}
        onAskCoach={onAskCoach}
      />
    );

    expect(screen.getByRole('dialog', { name: 'צפייה חוזרת בסט: סקוואט' })).toBeTruthy();

    const video = document.querySelector('video') as HTMLVideoElement | null;
    expect(video).not.toBeNull();
    expect(video?.playsInline).toBe(true);
    expect(video?.getAttribute('src')).toBe(clip.url);

    // Form Score summary strip
    expect(screen.getByText('ציון טכניקה')).toBeTruthy();
    expect(screen.getByText('2/3')).toBeTruthy();

    // Tapping rep 2 seeks video to startAt - 0.25 and triggers playback
    const rep2Btn = screen.getByRole('button', { name: /חזרה 2/ });
    fireEvent.click(rep2Btn);
    expect(video?.currentTime).toBeCloseTo(3.95, 2);
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(rep2Btn.getAttribute('aria-pressed')).toBe('true');

    // 0.5x / 1x playback speed toggle updates video.playbackRate and persists across rep seeks
    const slowBtn = screen.getByRole('button', { name: 'הילוך איטי 0.5x' });
    fireEvent.click(slowBtn);
    expect(slowBtn.getAttribute('aria-pressed')).toBe('true');
    expect(video?.playbackRate).toBe(0.5);
    fireEvent.click(screen.getByRole('button', { name: /חזרה 1/ }));
    expect(video?.playbackRate).toBe(0.5);
    fireEvent.click(screen.getByRole('button', { name: 'מהירות רגילה 1x' }));
    expect(video?.playbackRate).toBe(1);

    // Download button triggers clip.download
    fireEvent.click(screen.getByRole('button', { name: 'הורדת סרטון' }));
    expect(download).toHaveBeenCalledTimes(1);

    // Coach handoff passes structured Hebrew summary
    fireEvent.click(screen.getByRole('button', { name: 'שאלו את המאמן' }));
    expect(onAskCoach).toHaveBeenCalledWith(expect.stringContaining('ניתוח סט — סקוואט'));

    // Privacy disclaimer visible
    expect(screen.getByText('הסרטון נשמר זמנית במכשיר בלבד ויימחק בסגירה')).toBeTruthy();

    // Close button invokes onClose
    fireEvent.click(screen.getByRole('button', { name: 'סגירה' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
