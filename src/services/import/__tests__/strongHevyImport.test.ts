import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutSession } from '../../../types';
import { isUuid } from '../../../utils/id';

const sessionDbMock = vi.hoisted(() => ({
  getAllWorkoutSessions: vi.fn(async (): Promise<WorkoutSession[]> => []),
  saveImportedWorkoutSessions: vi.fn(
    async (_sessions: readonly WorkoutSession[]): Promise<void> => {}
  ),
}));

vi.mock('../../sessionDb', () => ({
  getAllWorkoutSessions: sessionDbMock.getAllWorkoutSessions,
  saveImportedWorkoutSessions: sessionDbMock.saveImportedWorkoutSessions,
}));

import {
  commitExternalWorkoutImport,
  computeSessionFingerprint,
  parseCsvText,
  parseExternalDate,
  parseStrongDuration,
  parseStrongOrHevyCsv,
} from '../strongHevyImport';

function must<T>(value: T | undefined, label = 'expected value'): T {
  if (value === undefined) {
    throw new Error(`Test assertion failed: ${label} was undefined`);
  }
  return value;
}

beforeEach(() => {
  sessionDbMock.getAllWorkoutSessions.mockReset().mockResolvedValue([]);
  sessionDbMock.saveImportedWorkoutSessions.mockReset().mockResolvedValue(undefined);
});

describe('RFC-4180 CSV parser & primitive helpers', () => {
  it('strips UTF-8 BOM, handles CRLF, quoted commas, escaped quotes, and embedded newlines', () => {
    const csv =
      '\uFEFFDate,Workout Name,Notes\r\n' +
      '2025-12-14 18:30:00,"Push, Heavy","Felt ""strong""\r\nNext line"\r\n';

    const parsed = parseCsvText(csv);
    expect(parsed.delimiter).toBe(',');
    expect(parsed.headers).toEqual(['Date', 'Workout Name', 'Notes']);
    expect(parsed.rows).toEqual([
      ['2025-12-14 18:30:00', 'Push, Heavy', 'Felt "strong"\r\nNext line'],
    ]);
  });

  it('auto-detects semicolon delimiter for EU Strong exports', () => {
    const csv =
      'Date;Workout Name;Duration;Exercise Name;Set Order;Weight;Reps\n' +
      '2025-11-10 09:00:00;Full Body;45m;Bench Press (Barbell);1;82,5;8\n';

    const parsed = parseCsvText(csv);
    expect(parsed.delimiter).toBe(';');
    expect(parsed.headers).toHaveLength(7);
    expect(parsed.rows[0]?.[5]).toBe('82,5');
  });

  it('parses Strong duration strings across hour/minute/second/colon formats', () => {
    expect(parseStrongDuration('1h 12m')).toBe(4320);
    expect(parseStrongDuration('1h 15m 30s')).toBe(4530);
    expect(parseStrongDuration('45m')).toBe(2700);
    expect(parseStrongDuration('2700s')).toBe(2700);
    expect(parseStrongDuration('01:15:00')).toBe(4500);
    expect(parseStrongDuration('45:30')).toBe(2730);
    expect(parseStrongDuration('')).toBe(0);
  });

  it('parses Hevy human dates, US dates, local timestamps, and ISO timestamps', () => {
    const hevy = parseExternalDate('14 Dec 2025, 18:30');
    expect(hevy).not.toBeNull();
    expect(hevy?.getFullYear()).toBe(2025);
    expect(hevy?.getMonth()).toBe(11);
    expect(hevy?.getDate()).toBe(14);
    expect(hevy?.getHours()).toBe(18);
    expect(hevy?.getMinutes()).toBe(30);

    const us12h = parseExternalDate('Dec 14, 2025, 6:30 PM');
    expect(us12h?.getHours()).toBe(18);
    expect(us12h?.getMinutes()).toBe(30);

    const iso = parseExternalDate('2025-12-14T18:30:00Z');
    expect(iso?.toISOString()).toBe('2025-12-14T18:30:00.000Z');

    expect(parseExternalDate('not-a-date')).toBeNull();
  });
});

describe('Strong CSV importer', () => {
  it('parses standard Strong CSV with warmups, F/D markers, quoted notes, RPE, and duration', () => {
    const strongCsv = [
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE',
      '2025-12-14 18:00:00,Upper Push,1h 15m,Bench Press (Barbell),W,60,10,0,0,"Warmup, felt smooth","Great ""energy"" session",',
      '2025-12-14 18:00:00,Upper Push,1h 15m,Bench Press (Barbell),1,100,5,0,0,"Paused reps","Great ""energy"" session",8.5',
      '2025-12-14 18:00:00,Upper Push,1h 15m,Bench Press (Barbell),F,100,4,0,0,"Last rep grinder",,10',
      '2025-12-14 18:00:00,Upper Push,1h 15m,Bench Press (Barbell),D,80,8,0,0,"Drop set",,9',
      '2025-12-14 18:00:00,Upper Push,1h 15m,Overhead Press (Barbell),1,55,6,0,0,,,8',
      '2025-12-14 18:00:00,Upper Push,1h 15m,Overhead Press (Barbell),Rest Timer,0,0,0,90,,,',
    ].join('\r\n');

    const preview = parseStrongOrHevyCsv(strongCsv);

    expect(preview.source).toBe('Strong');
    expect(preview.sessions).toHaveLength(1);
    expect(preview.totalSets).toBe(5);
    expect(preview.skippedRows).toBe(1); // Rest Timer row skipped
    expect(preview.earliestDate).toBe('2025-12-14');
    expect(preview.latestDate).toBe('2025-12-14');
    expect(preview.sampleTitles).toEqual(['Upper Push']);

    const session = must(preview.sessions[0], 'session');
    expect(isUuid(session.id)).toBe(true);
    expect(session.status).toBe('completed');
    expect(session.date).toBe('2025-12-14');
    expect(session.duration).toBe(4500); // 1h 15m
    expect(session.notes).toBe('Upper Push\nGreat "energy" session');
    expect(session.muscleGroups).toEqual(['Chest', 'Shoulders']);

    // Working sets only: (100*5) + (100*4) + (80*8) + (55*6) = 500 + 400 + 640 + 330 = 1870
    // Warmup set (60*10 = 600) must NOT count toward totalVolume
    expect(session.totalVolume).toBe(1870);

    const bench = must(session.exercises[0], 'bench exercise');
    expect(bench.exerciseName).toBe('לחיצת חזה | Bench Press');
    expect(bench.name).toBe('לחיצת חזה | Bench Press');
    expect(bench.exerciseId).toBe('builtin-bench-press');
    expect(bench.targetMuscle).toBe('Chest');
    expect(bench.muscleGroup).toBe('Chest');
    expect(bench.sets).toHaveLength(4);

    const warmupSet = must(bench.sets[0], 'warmup set');
    expect(warmupSet).toMatchObject({
      setNumber: 1,
      weight: 60,
      reps: 10,
      isWarmup: true,
      isCompleted: true,
      notes: 'Warmup, felt smooth',
      rpe: null,
    });
    expect(warmupSet.completedAt).toBeTruthy();

    expect(must(bench.sets[1], 'working set')).toMatchObject({
      setNumber: 2,
      weight: 100,
      reps: 5,
      isWarmup: false,
      rpe: 8.5,
    });
    expect(must(bench.sets[2], 'failure set')).toMatchObject({
      setNumber: 3,
      weight: 100,
      reps: 4,
      isWarmup: false,
      isFailure: true,
      rpe: 10,
    });
    expect(must(bench.sets[3], 'drop set')).toMatchObject({
      setNumber: 4,
      weight: 80,
      reps: 8,
      isWarmup: false,
      isDropSet: true,
      rpe: 9,
    });

    const ohp = must(session.exercises[1], 'ohp exercise');
    expect(ohp.exerciseName).toBe('לחיצת כתפיים | Overhead Press');
    expect(ohp.targetMuscle).toBe('Shoulders');
  });

  it('converts lb / lbs weights to kg rounded to nearest 0.5 kg', () => {
    const lbCsv = [
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Weight Unit,Reps,Distance,Seconds,Notes,Workout Notes,RPE',
      '2025-12-01 10:00:00,Strength,45m,Squat (Barbell),1,225,lbs,5,0,0,,,8',
      '2025-12-01 10:00:00,Strength,45m,Squat (Barbell),2,135,lb,10,0,0,,,7',
      '2025-12-01 10:00:00,Strength,45m,Squat (Barbell),3,100,lbs,12,0,0,,,',
    ].join('\n');

    const preview = parseStrongOrHevyCsv(lbCsv);
    const session = must(preview.sessions[0], 'session');
    const squat = must(session.exercises[0], 'squat exercise');

    // 225 lb = 102.058 kg -> 102 kg; 135 lb = 61.235 kg -> 61 kg; 100 lb = 45.359 kg -> 45.5 kg
    expect(must(squat.sets[0]).weight).toBe(102);
    expect(must(squat.sets[1]).weight).toBe(61);
    expect(must(squat.sets[2]).weight).toBe(45.5);
    expect(session.totalVolume).toBe(102 * 5 + 61 * 10 + 45.5 * 12);
    expect(squat.exerciseName).toBe('סקוואט | Back Squat');
    expect(squat.targetMuscle).toBe('Legs');
  });

  it('parses semicolon-delimited EU Strong exports with decimal commas and seconds duration', () => {
    const euCsv = [
      '\uFEFFDate;Workout Name;Duration;Exercise Name;Set Order;Weight;Reps;Distance;Seconds;Notes;Workout Notes;RPE',
      '2025-11-20 07:30:00;Leg Day;2700s;Squat (Barbell);1;102,5;5;0;0;"Solid depth";"Early morning";8,5',
      '2025-11-20 07:30:00;Leg Day;2700s;Romanian Deadlift (Barbell);1;90,5;8;0;0;;;8',
    ].join('\r\n');

    const preview = parseStrongOrHevyCsv(euCsv);
    expect(preview.source).toBe('Strong');
    expect(preview.sessions).toHaveLength(1);
    const session = must(preview.sessions[0], 'eu session');
    const squat = must(session.exercises[0], 'squat');
    const rdl = must(session.exercises[1], 'rdl');

    expect(session.duration).toBe(2700);
    expect(must(squat.sets[0]).weight).toBe(102.5);
    expect(must(squat.sets[0]).rpe).toBe(8.5);
    expect(rdl.exerciseName).toBe('דדליפט רומני | Romanian Deadlift (RDL)');
    expect(must(rdl.sets[0]).weight).toBe(90.5);
    expect(session.totalVolume).toBe(102.5 * 5 + 90.5 * 8);
  });
});

describe('Hevy CSV importer', () => {
  it('parses multi-workout Hevy CSV with human timestamps, warmups, weight_kg, rpe, and ISO fallback', () => {
    const hevyCsv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
      '"Pull Day","14 Dec 2025, 18:30","14 Dec 2025, 19:35","Back focus","Deadlift (Barbell)",,"Use straps on top set",0,warmup,70,5,,,',
      '"Pull Day","14 Dec 2025, 18:30","14 Dec 2025, 19:35","Back focus","Deadlift (Barbell)",,"Use straps on top set",1,normal,140,5,,,8.5',
      '"Pull Day","14 Dec 2025, 18:30","14 Dec 2025, 19:35","Back focus","Lat Pulldown (Cable)",,"Full stretch",0,normal,65,10,,,8',
      '"Pull Day","14 Dec 2025, 18:30","14 Dec 2025, 19:35","Back focus","Lat Pulldown (Cable)",,"Full stretch",1,dropset,50,12,,,9.5',
      '"Core & Custom","2025-12-01T08:00:00Z","2025-12-01T08:30:00Z","","Plank","","",0,normal,0,0,,60,',
      '"Core & Custom","2025-12-01T08:00:00Z","2025-12-01T08:30:00Z","","Bulgarian Unicorn Press","","Custom gym machine",0,normal,40,12,,,7',
    ].join('\n');

    const preview = parseStrongOrHevyCsv(hevyCsv);

    expect(preview.source).toBe('Hevy');
    expect(preview.sessions).toHaveLength(2);
    expect(preview.totalSets).toBe(6);
    expect(preview.skippedRows).toBe(0);
    expect(preview.earliestDate).toBe('2025-12-01');
    expect(preview.latestDate).toBe('2025-12-14');
    expect(preview.sampleTitles).toEqual(['Pull Day', 'Core & Custom']);

    // Sorted newest first
    const pullDay = must(preview.sessions[0], 'pull day');
    expect(pullDay.date).toBe('2025-12-14');
    expect(pullDay.duration).toBe(3900); // 65 min
    expect(pullDay.notes).toBe('Pull Day\nBack focus');
    expect(pullDay.muscleGroups).toEqual(['Back']);
    // Working sets only: 140*5 + 65*10 + 50*12 = 700 + 650 + 600 = 1950
    expect(pullDay.totalVolume).toBe(1950);

    const deadlift = must(pullDay.exercises[0], 'deadlift');
    expect(deadlift.exerciseName).toBe('דדליפט | Deadlift');
    expect(deadlift.exerciseId).toBe('builtin-deadlift');
    expect(deadlift.notes).toBe('Use straps on top set'); // deduplicated across rows
    expect(must(deadlift.sets[0]).isWarmup).toBe(true);
    expect(must(deadlift.sets[1]).isWarmup).toBe(false);
    expect(must(deadlift.sets[1]).rpe).toBe(8.5);

    const pulldown = must(pullDay.exercises[1], 'pulldown');
    expect(pulldown.exerciseName).toBe('משיכת פולי עליון | Lat Pulldown');
    expect(must(pulldown.sets[1]).isDropSet).toBe(true);

    // Second workout: timed built-in Plank + unmatched custom fallback
    const coreSession = must(preview.sessions[1], 'core session');
    expect(coreSession.duration).toBe(1800);
    expect(coreSession.muscleGroups).toEqual(['Core']);
    const plank = must(coreSession.exercises[0], 'plank');
    expect(plank.exerciseName).toBe('פלאנק | Plank');
    expect(must(plank.sets[0]).duration).toBe(60);

    const customEx = must(coreSession.exercises[1], 'custom exercise');
    expect(customEx.exerciseName).toBe('Bulgarian Unicorn Press');
    expect(customEx.targetMuscle).toBe('Other');
    expect(customEx.muscleGroup).toBe('Other');
    expect(customEx.exerciseId).toBe('imported-bulgarian-unicorn-press');
    expect(customEx.notes).toBe('Custom gym machine');
  });

  it('supports Hevy weight_lbs exports and converts to kg rounded to 0.5 kg', () => {
    const hevyLbsCsv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_lbs,reps,distance_miles,duration_seconds,rpe',
      '"Chest","02 Jan 2026, 10:00","02 Jan 2026, 10:40","","Incline Bench Press (Dumbbell)",,,0,normal,50,10,,,8',
    ].join('\n');

    const preview = parseStrongOrHevyCsv(hevyLbsCsv);
    const session = must(preview.sessions[0], 'chest session');
    const ex = must(session.exercises[0], 'incline press');
    expect(ex.exerciseName).toBe('לחיצת חזה בשיפוע חיובי | Incline Dumbbell Press');
    expect(ex.targetMuscle).toBe('Chest');
    // 50 lb = 22.6796 kg -> 22.5 kg
    expect(must(ex.sets[0]).weight).toBe(22.5);
  });
});

describe('Exercise matching (Hebrew & bilingual names)', () => {
  it('resolves Hebrew exercise names and slang aliases directly to SparkOS built-ins', () => {
    const csv = [
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps',
      '2025-12-10 17:00:00,אימון חזה וגב,50m,לחיצת חזה,1,80,8',
      '2025-12-10 17:00:00,אימון חזה וגב,50m,מתח,1,0,10',
      '2025-12-10 17:00:00,אימון חזה וגב,50m,לג פרס,1,160,12',
    ].join('\n');

    const preview = parseStrongOrHevyCsv(csv);
    const session = must(preview.sessions[0], 'hebrew session');
    expect(must(session.exercises[0]).exerciseName).toBe('לחיצת חזה | Bench Press');
    expect(must(session.exercises[1]).exerciseName).toBe('מתח | Pull Up');
    expect(must(session.exercises[2]).exerciseName).toBe('לחיצת רגליים | Leg Press');
    expect(session.muscleGroups).toEqual(['Chest', 'Back', 'Legs']);
  });
});

describe('Deduplication & commitExternalWorkoutImport', () => {
  const sampleCsv = [
    'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
    '"Push A","10 Dec 2025, 18:00","10 Dec 2025, 19:00","","Bench Press (Barbell)",,,0,normal,80,8,,,8',
    '"Pull A","12 Dec 2025, 18:00","12 Dec 2025, 19:00","","Deadlift (Barbell)",,,0,normal,120,5,,,8.5',
  ].join('\n');

  it('produces identical deterministic session IDs and fingerprints across re-parses', () => {
    const first = parseStrongOrHevyCsv(sampleCsv);
    const second = parseStrongOrHevyCsv(sampleCsv);

    expect(first.sessions.map((s) => s.id)).toEqual(second.sessions.map((s) => s.id));
    expect(first.sessions.map(computeSessionFingerprint)).toEqual(
      second.sessions.map(computeSessionFingerprint)
    );
  });

  it('skips workouts already present in IndexedDB by fingerprint or ID and inserts only new ones', async () => {
    const preview = parseStrongOrHevyCsv(sampleCsv);
    const pullSession = must(preview.sessions[0], 'pull session');
    const pushSession = must(preview.sessions[1], 'push session');

    // Pretend Push A already exists in IndexedDB under a DIFFERENT random UUID
    const existingPushCopy: WorkoutSession = {
      ...pushSession,
      id: '11111111-1111-4111-8111-111111111111',
    };
    sessionDbMock.getAllWorkoutSessions.mockResolvedValueOnce([existingPushCopy]);

    const result = await commitExternalWorkoutImport(preview.sessions);

    expect(result).toEqual({ imported: 1, skippedDuplicates: 1 });
    expect(sessionDbMock.saveImportedWorkoutSessions).toHaveBeenCalledTimes(1);
    expect(sessionDbMock.saveImportedWorkoutSessions).toHaveBeenCalledWith([pullSession]);
  });

  it('does not write when every session is a duplicate', async () => {
    const preview = parseStrongOrHevyCsv(sampleCsv);
    sessionDbMock.getAllWorkoutSessions.mockResolvedValueOnce(preview.sessions);

    const result = await commitExternalWorkoutImport(preview.sessions);

    expect(result).toEqual({ imported: 0, skippedDuplicates: 2 });
    expect(sessionDbMock.saveImportedWorkoutSessions).not.toHaveBeenCalled();
  });
});

describe('Invalid & empty CSV Hebrew errors', () => {
  it('throws clear Hebrew error for empty or whitespace-only CSV', () => {
    expect(() => parseStrongOrHevyCsv('')).toThrow(/ריק/);
    expect(() => parseStrongOrHevyCsv('   \r\n  ')).toThrow(/ריק/);
  });

  it('throws clear Hebrew error for unrecognized CSV headers', () => {
    const unknownCsv = 'Name,Email,Age\nDana,dana@example.com,30\n';
    expect(() => parseStrongOrHevyCsv(unknownCsv)).toThrow(/Strong או Hevy/);
  });

  it('throws clear Hebrew error when headers match but there are 0 data rows', () => {
    const headersOnly = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps\n';
    expect(() => parseStrongOrHevyCsv(headersOnly)).toThrow(/אינו מכיל שורות אימונים/);
  });

  it('throws clear Hebrew error when all rows are invalid or non-set rows', () => {
    const onlyBadRows = [
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps',
      'bad-date,Push,45m,Bench Press (Barbell),1,80,8',
      '2025-12-14 18:00:00,Push,45m,Bench Press (Barbell),Rest Timer,0,0',
    ].join('\n');
    expect(() => parseStrongOrHevyCsv(onlyBadRows)).toThrow(/לא נמצאו אימונים תקינים/);
  });
});
