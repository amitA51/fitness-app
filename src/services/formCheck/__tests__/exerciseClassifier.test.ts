import { describe, expect, it } from 'vitest';
import {
  MODIFIER_LABEL_HE,
  type VariationModifier,
  classifyExercise,
  extractVariationModifiers,
} from '../exerciseClassifier';
import { type Landmark, type SideJoints, createGeometry } from '../geometry';
import { type Joints, buildKind } from '../kinds';
import { KIND_SETUP, SUPPORTED_EXERCISE_COUNT, formCheckKindFor } from '../moves';
import {
  FAULT_BONES,
  FAULT_JOINTS,
  FAULT_VECTOR,
  type MoveKind,
  PRIMARY_ANGLE_JOINTS,
  RULE,
  RULES,
} from '../rules';

const ALL_KINDS = Object.keys(KIND_SETUP) as MoveKind[];
const NEW_REP_KINDS: readonly MoveKind[] = [
  'pulldown',
  'cablerow',
  'pushdown',
  'facepull',
  'chestfly',
  'legpress',
  'legext',
  'legcurl',
  'crunch',
];
const NEW_HOLD_KINDS: readonly MoveKind[] = ['wallsit', 'hollowhold'];
const EMOJI_RE = /\p{Extended_Pictographic}/u;
const BIDI_GLYPH_RE = /[≤≥<>]/;

describe('Camera V4 catalog, rules, and directional fault vectors', () => {
  it('defines all 43 MoveKinds across KIND_SETUP, PRIMARY_ANGLE_JOINTS, and catalog coverage', () => {
    expect(ALL_KINDS).toHaveLength(43);
    expect(Object.keys(PRIMARY_ANGLE_JOINTS)).toHaveLength(43);
    expect(SUPPORTED_EXERCISE_COUNT).toBeGreaterThanOrEqual(265);
    expect(SUPPORTED_EXERCISE_COUNT).toBeLessThanOrEqual(290);

    for (const kind of ALL_KINDS) {
      const setup = KIND_SETUP[kind];
      expect(setup).toBeDefined();
      expect(['upper', 'lower', 'full']).toContain(setup.partialBody);
      expect(setup.tip.trim().length).toBeGreaterThan(10);
      expect(setup.tip).not.toMatch(EMOJI_RE);
      expect(setup.tip).not.toMatch(BIDI_GLYPH_RE);

      const angle = PRIMARY_ANGLE_JOINTS[kind];
      expect(angle).toBeDefined();
      expect(angle.nameHe.trim().length).toBeGreaterThan(1);
      for (const triple of [angle.left, angle.right]) {
        expect(triple).toHaveLength(3);
        for (const idx of triple) {
          expect(Number.isInteger(idx)).toBe(true);
          expect(idx).toBeGreaterThanOrEqual(0);
          expect(idx).toBeLessThanOrEqual(32);
        }
      }
    }

    for (const kind of NEW_HOLD_KINDS) {
      expect(KIND_SETUP[kind].hold).toBe(true);
    }
  });

  it('gives every FormRule a valid fix drill, short Hebrew cue, joints, bones, and normalized FAULT_VECTOR', () => {
    expect(RULES.length).toBe(63);
    expect(Object.keys(FAULT_VECTOR)).toHaveLength(RULES.length);
    expect(Object.keys(FAULT_JOINTS)).toHaveLength(RULES.length);
    expect(Object.keys(FAULT_BONES)).toHaveLength(RULES.length);

    for (const r of RULES) {
      expect(r.cue.trim().split(/\s+/).length).toBeLessThanOrEqual(3);
      expect(r.fix.trim().length).toBeGreaterThan(15);

      for (const field of [r.name, r.cue, r.short, r.measure, r.bad, r.why, r.fix]) {
        expect(field, `${r.id} has emoji`).not.toMatch(EMOJI_RE);
        expect(field, `${r.id} has bidi-mirrored glyph`).not.toMatch(BIDI_GLYPH_RE);
      }

      const joints = FAULT_JOINTS[r.id];
      const bones = FAULT_BONES[r.id];
      expect(joints.length).toBeGreaterThanOrEqual(2);
      expect(bones.length).toBeGreaterThanOrEqual(1);
      for (const idx of joints) {
        expect(Number.isInteger(idx)).toBe(true);
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThanOrEqual(32);
      }
      for (const [a, b] of bones) {
        expect(a).toBeGreaterThanOrEqual(0);
        expect(a).toBeLessThanOrEqual(32);
        expect(b).toBeGreaterThanOrEqual(0);
        expect(b).toBeLessThanOrEqual(32);
      }

      const vec = FAULT_VECTOR[r.id];
      expect(vec, `missing FAULT_VECTOR for ${r.id}`).toBeDefined();
      expect(['hip', 'knee', 'shoulder', 'elbow', 'wrist', 'ankle', 'torso']).toContain(vec.joint);
      expect(Math.hypot(vec.dx, vec.dy)).toBeCloseTo(1, 2);
      expect(vec.labelHe.trim().length).toBeGreaterThan(2);
      expect(vec.labelHe).not.toMatch(EMOJI_RE);
      expect(vec.labelHe).not.toMatch(BIDI_GLYPH_RE);
    }
  });
});

describe('Variation modifier extraction and Hebrew labels', () => {
  it('defines natural Hebrew labels for all 18 variation modifiers', () => {
    const allMods = Object.keys(MODIFIER_LABEL_HE) as VariationModifier[];
    expect(allMods).toHaveLength(18);
    for (const m of allMods) {
      expect(MODIFIER_LABEL_HE[m].trim().length).toBeGreaterThan(1);
      expect(MODIFIER_LABEL_HE[m]).not.toMatch(EMOJI_RE);
      expect(MODIFIER_LABEL_HE[m]).not.toMatch(BIDI_GLYPH_RE);
    }
  });

  it('extracts bilingual equipment, angle, grip, stance, and tempo modifiers accurately', () => {
    expect(extractVariationModifiers('Incline Dumbbell Press')).toEqual(
      expect.arrayContaining(['incline', 'dumbbell'])
    );
    expect(extractVariationModifiers('Decline Barbell Bench Press')).toEqual(
      expect.arrayContaining(['decline', 'barbell'])
    );
    expect(extractVariationModifiers('Single-Arm Cable Row')).toEqual(
      expect.arrayContaining(['single_arm', 'cable'])
    );
    expect(extractVariationModifiers('Single-Leg Smith Machine Split Squat')).toEqual(
      expect.arrayContaining(['single_leg', 'smith'])
    );
    expect(extractVariationModifiers('Paused Sumo Deadlift')).toEqual(
      expect.arrayContaining(['paused', 'sumo'])
    );
    expect(extractVariationModifiers('Tempo Wide-Grip Lat Pulldown')).toEqual(
      expect.arrayContaining(['tempo', 'wide'])
    );
    expect(extractVariationModifiers('Close Grip Seated Band Row')).toEqual(
      expect.arrayContaining(['narrow', 'seated', 'band'])
    );
    expect(extractVariationModifiers('Standing Kettlebell Press')).toEqual(
      expect.arrayContaining(['standing', 'kettlebell'])
    );
    expect(extractVariationModifiers('לחיצת חזה בשיפוע חיובי במכונה')).toEqual(
      expect.arrayContaining(['incline', 'machine'])
    );
    expect(extractVariationModifiers('פשיטת מרפקים בחבל ביד אחת')).toEqual(
      expect.arrayContaining(['cable', 'single_arm'])
    );
    expect(extractVariationModifiers('סקוואט סומו עם עצירה בתחתית')).toEqual(
      expect.arrayContaining(['sumo', 'paused'])
    );
    expect(extractVariationModifiers('לחיצת חזה בשיפוע שלילי')).toContain('decline');
    expect(extractVariationModifiers('לחיצת חזה בשיפוע שלילי')).not.toContain('tempo');
  });
});

describe('Smart bilingual exercise classifier (25+ custom gym variations)', () => {
  const CASES: ReadonlyArray<readonly [string, MoveKind]> = [
    // Hebrew custom gym variations
    ['סקוואט בולגרי עם משקולות יד', 'split'],
    ['פשיטת מרפקים בחבל ביד אחת', 'pushdown'],
    ['משיכת פולי אחיזה רחבה', 'pulldown'],
    ['לחיצת חזה בשיפוע חיובי במכונה', 'bench'],
    ['חתירה בכבל בישיבה אחיזה צרה', 'cablerow'],
    ['פייס פול בחבל עם עצירה', 'facepull'],
    ['פרפר בכבלים בעמידה', 'chestfly'],
    ['פרפר הפוך במכונה לכתף אחורית', 'fly'],
    ['לחיצת רגליים בשיפוע 45 מעלות', 'legpress'],
    ['פשיטת ברכיים במכונה ברגל אחת', 'legext'],
    ['כפיפת ברכיים בשכיבה במכונה', 'legcurl'],
    ['כפיפות בטן בכבל על הברכיים', 'crunch'],
    ['ישיבת קיר סטטית עם משקולת', 'wallsit'],
    ['החזקת סירה עם ידיים ישרות', 'hollowhold'],
    ['שכיבות סמיכה על הברכיים טמפו איטי', 'kneepush'],
    ['דדליפט רומני ברגל אחת עם קטלבל', 'slrdl'],
    ['היפ תראסט בסמית עם עצירה', 'bridge'],
    ['כפיפות מרפקים בכיסא כומר במוט EZ', 'curl'],
    ['פשיטת מרפקים מעל הראש בחבל', 'overhead'],
    ['לחיצת כתפיים בישיבה עם משקולות יד', 'press'],
    // English custom gym variations
    ['Single-Arm Cable Lat Pulldown', 'pulldown'],
    ['Paused Incline Smith Machine Bench Press', 'bench'],
    ['Seated Close-Grip Cable Row', 'cablerow'],
    ['Single-Arm Rope Tricep Pushdown', 'pushdown'],
    ['Standing Cable Face Pull', 'facepull'],
    ['Incline Cable Chest Fly', 'chestfly'],
    ['45-Degree Single-Leg Press', 'legpress'],
    ['Seated Machine Leg Extension', 'legext'],
    ['Lying Hamstring Curl Tempo', 'legcurl'],
    ['Weighted Declined Sit-Up Crunch', 'crunch'],
    ['Weighted Wall Sit Hold', 'wallsit'],
    ['Hollow Body Hold Bent Knee', 'hollowhold'],
    ['Knee Push-Up Slow Eccentric', 'kneepush'],
    ['Dumbbell Bulgarian Split Squat Paused', 'split'],
    ['Kettlebell Sumo Deadlift', 'deadlift'],
  ];

  it.each(CASES)('classifies "%s" as %s', (name, expected) => {
    const res = classifyExercise(name);
    expect(res, `expected ${name} -> ${expected}`).not.toBeNull();
    expect(res?.kind).toBe(expected);
    expect(formCheckKindFor(name)).toBe(expected);
  });

  it('distinguishes exact, alias, and inferred confidence levels and produces contextual cues', () => {
    const exact = classifyExercise('סקוואט אחורי | Back Squat');
    expect(exact?.confidence).toBe('exact');
    expect(exact?.kind).toBe('squat');

    const alias = classifyExercise('פולי עליון');
    expect(alias?.confidence).toBe('alias');
    expect(alias?.kind).toBe('pulldown');

    const inferred = classifyExercise('פשיטת מרפקים בחבל ביד אחת');
    expect(inferred?.confidence).toBe('inferred');
    expect(inferred?.kind).toBe('pushdown');
    expect(inferred?.modifiers).toEqual(expect.arrayContaining(['cable', 'single_arm']));
    expect(inferred?.customCueHe).toContain('הצד העובד');

    const sumoInferred = classifyExercise('Paused Sumo Squat');
    expect(sumoInferred?.customCueHe).toContain('עצירה');
  });

  it('uses optional muscleGroup hint to disambiguate minimal names', () => {
    expect(classifyExercise('לחיצה במכונה', { muscleGroup: 'Chest' })?.kind).toBe('bench');
    expect(classifyExercise('לחיצה במכונה', { muscleGroup: 'Shoulders' })?.kind).toBe('press');
    expect(classifyExercise('לחיצה במכונה', { muscleGroup: 'Legs' })?.kind).toBe('legpress');
    expect(classifyExercise('כפיפה במכונה', { muscleGroup: 'Legs' })?.kind).toBe('legcurl');
  });

  it('rejects non-camera cardio, outdoor sports, stretches, carries, and empty input', () => {
    const excluded = [
      '',
      '   ',
      undefined,
      null,
      'שחייה | Swimming',
      'ריצה | Running',
      'כדורגל | Soccer',
      'כדורסל | Basketball',
      'טניס | Tennis',
      'פאדל | Padel',
      'יוגה | Yoga',
      'פילאטיס | Pilates',
      'אופני כושר | Stationary Bike',
      'אליפטיקל | Elliptical',
      'מכונת מדרגות | Stair Climber',
      'מכונת חתירה | Rowing Machine',
      'מכרעים בהליכה | Walking Lunges',
      'הליכת חקלאי | Farmer’s Walk',
      'מתיחת מיתרי הירך בעמידה | Standing Hamstring Stretch',
      'גליל עיסוי | Foam Rolling',
      'דחיפת מזחלת | Sled Push',
      'גלים בחבלים | Battle Rope Waves',
    ];
    for (const item of excluded) {
      expect(classifyExercise(item), `expected ${String(item)} to be null`).toBeNull();
      expect(
        formCheckKindFor(item),
        `expected formCheckKindFor(${String(item)}) to be null`
      ).toBeNull();
    }
  });
});

describe('New V4 buildKind handlers in kinds.ts', () => {
  const g = createGeometry(720, 1280);
  const pt = (x: number, y: number, visibility = 0.95): Landmark => ({ x, y, visibility });
  const makeJoints = (overrides: Partial<SideJoints> = {}): Joints => {
    const side = {
      ear: pt(0.5, 0.2),
      s: pt(0.5, 0.35),
      e: pt(0.5, 0.5),
      w: pt(0.5, 0.65),
      h: pt(0.5, 0.65),
      k: pt(0.5, 0.8),
      a: pt(0.5, 0.95),
      heel: pt(0.5, 0.96),
      toe: pt(0.54, 0.96),
    };
    const l = { ...side, s: pt(0.4, 0.35), e: pt(0.25, 0.35), w: pt(0.15, 0.35) };
    const r = { ...side, s: pt(0.6, 0.35), e: pt(0.75, 0.35), w: pt(0.85, 0.35) };
    return {
      ...side,
      nose: pt(0.5, 0.18),
      mouth: pt(0.5, 0.22),
      l,
      r,
      front: l,
      back: r,
      ...overrides,
    };
  };

  it('builds all 9 new rep-based kinds and returns null for new holds (wallsit, hollowhold)', () => {
    for (const kind of NEW_REP_KINDS) {
      const def = buildKind(kind, g);
      expect(def, `buildKind(${kind}) should return a KindDef`).not.toBeNull();
      if (!def) continue;

      const j = makeJoints();
      expect(typeof def.ready(j)).toBe('boolean');
      const m = def.metric(j);
      expect(Number.isFinite(m)).toBe(true);

      const state = def.start(j, m);
      for (let i = 0; i < 6; i++) {
        def.frame(j, state, i * 100);
      }
      const flags = [...(def.live?.(state) ?? []), ...def.judge(state)].filter(
        (f): f is keyof typeof RULE => typeof f === 'string'
      );
      for (const id of flags) {
        expect(RULE[id].kinds, `${kind} emitted rule ${id} not belonging to it`).toContain(kind);
      }
      expect(def.detail(state).length).toBeGreaterThan(4);
    }

    for (const holdKind of NEW_HOLD_KINDS) {
      expect(buildKind(holdKind, g)).toBeNull();
    }
  });

  it('handles partial-body joints cleanly (upper kinds ignore legs; lower kinds ignore arms)', () => {
    const zero: Landmark = { x: 0, y: 0, visibility: 0 };
    const upperOnlyJoints = makeJoints({ k: zero, a: zero, heel: zero, toe: zero });
    for (const kind of ['pulldown', 'cablerow', 'pushdown', 'facepull', 'chestfly'] as const) {
      const def = buildKind(kind, g);
      expect(def).not.toBeNull();
      expect(def?.need).not.toContain('k');
      expect(def?.need).not.toContain('a');
      const m = def!.metric(upperOnlyJoints);
      expect(Number.isFinite(m)).toBe(true);
      const st = def!.start(upperOnlyJoints, m);
      def!.frame(upperOnlyJoints, st, 100);
      expect(() => def!.judge(st)).not.toThrow();
    }

    const lowerOnlyJoints = makeJoints({ e: zero, w: zero });
    for (const kind of ['legpress', 'legext', 'legcurl'] as const) {
      const def = buildKind(kind, g);
      expect(def).not.toBeNull();
      expect(def?.need).not.toContain('e');
      expect(def?.need).not.toContain('w');
      const m = def!.metric(lowerOnlyJoints);
      expect(Number.isFinite(m)).toBe(true);
      const st = def!.start(lowerOnlyJoints, m);
      def!.frame(lowerOnlyJoints, st, 100);
      expect(() => def!.judge(st)).not.toThrow();
    }
  });

  it('detects specific faults on the new rep-based families without cross-family leakage', () => {
    // 1. pulldown: excessive lean-back (>30°) triggers pullLean, shallow elbow (>105°) triggers pullShort
    const pd = buildKind('pulldown', g)!;
    const pdStart = makeJoints({
      s: pt(0.5, 0.35),
      e: pt(0.5, 0.2),
      w: pt(0.5, 0.08),
      h: pt(0.5, 0.65),
    });
    expect(pd.ready(pdStart)).toBe(true);
    const pdRep = pd.start(pdStart, pd.metric(pdStart));
    const pdBad = makeJoints({
      s: pt(0.2, 0.48), // ~45° lean back on 720x1280 portrait geometry
      e: pt(0.32, 0.42),
      w: pt(0.45, 0.34),
      h: pt(0.5, 0.65),
    });
    for (let i = 0; i < 5; i++) pd.frame(pdBad, pdRep, i * 33);
    expect(pd.judge(pdRep)).toContain('pullLean');
    expect(pd.judge(pdRep)).toContain('pullShort');

    // 2. legext: incomplete extension (<155°) triggers extShort; full extension (~170°) passes cleanly
    const le = buildKind('legext', g)!;
    const leStart = makeJoints({ h: pt(0.3, 0.6), k: pt(0.5, 0.6), a: pt(0.5, 0.85) });
    expect(le.ready(leStart)).toBe(true);
    const leShort = le.start(leStart, le.metric(leStart));
    le.frame(makeJoints({ h: pt(0.3, 0.6), k: pt(0.5, 0.6), a: pt(0.65, 0.72) }), leShort, 200);
    expect(le.judge(leShort)).toContain('extShort');
    const leClean = le.start(leStart, le.metric(leStart));
    le.frame(makeJoints({ h: pt(0.3, 0.6), k: pt(0.5, 0.6), a: pt(0.75, 0.61) }), leClean, 200);
    expect(le.judge(leClean).filter(Boolean)).toEqual([]);

    // 3. legpress: knee hyperextension (>174°) triggers legLock
    const lp = buildKind('legpress', g)!;
    const lpStart = makeJoints({ h: pt(0.3, 0.65), k: pt(0.55, 0.55), a: pt(0.8, 0.45) });
    expect(lp.ready(lpStart)).toBe(true);
    const lpRep = lp.start(lpStart, 178);
    lp.frame(makeJoints({ h: pt(0.3, 0.65), k: pt(0.5, 0.52), a: pt(0.7, 0.55) }), lpRep, 300);
    expect(lp.judge(lpRep)).toContain('legLock');
    expect(lp.judge(lpRep)).toContain('legShallow');

    // 4. chestfly: elbows bending (<105°) triggers flyBend; hands far apart triggers flyShort
    const cf = buildKind('chestfly', g)!;
    const cfState = cf.start(makeJoints(), 2.2);
    const cfBent = makeJoints();
    const bentL = { ...cfBent.l, s: pt(0.4, 0.35), e: pt(0.28, 0.42), w: pt(0.38, 0.45) };
    const bentR = { ...cfBent.r, s: pt(0.6, 0.35), e: pt(0.72, 0.42), w: pt(0.62, 0.45) };
    const cfFrame: Joints = { ...cfBent, l: bentL, r: bentR };
    for (let i = 0; i < 5; i++) cf.frame(cfFrame, cfState, i * 33);
    expect(cf.judge(cfState)).toContain('flyBend');
    expect(cf.judge(cfState)).toContain('flyShort');

    // 5. crunch: shallow crunch (>115°) triggers crunchShort; fast drop (<0.35s) triggers crunchFast
    const cr = buildKind('crunch', g)!;
    const crFlat = makeJoints({ s: pt(0.2, 0.7), h: pt(0.5, 0.7), k: pt(0.75, 0.6) });
    expect(cr.ready(crFlat)).toBe(true);
    const crRep = cr.start(crFlat, cr.metric(crFlat));
    // Shallow curl (~127° shoulder-hip-knee on 720x1280) then abrupt 150ms drop back to floor
    cr.frame(makeJoints({ s: pt(0.22, 0.65), h: pt(0.5, 0.7), k: pt(0.75, 0.6) }), crRep, 500);
    cr.frame(crFlat, crRep, 650);
    const crFlags = cr.judge(crRep);
    expect(crFlags).toContain('crunchShort');
    expect(crFlags).toContain('crunchFast');
  });
});
