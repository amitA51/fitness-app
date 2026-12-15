// ============================================================================
// One run, read like a coach would — a few short notes, most important first.
// ============================================================================
// Deterministic and offline: pacing (did they start too fast?), evenness of
// the kilometres, heart-rate drift on a steady run, whether an "easy" run was
// really easy, the long-run jump, and a heat note in the Israeli summer.

import type { CardioEffort } from '../../utils/cardio/session';
import { type PaceBand, paceEffort } from './paceBands';

export type InsightTone = 'good' | 'note' | 'warn';

export interface RunInsight {
  id: string;
  tone: InsightTone;
  title: string;
  body: string;
}

/** Second half this much slower (per km) than the first = faded. */
const POSITIVE_SPLIT = 0.04;
/** Second half this much faster = a negative split. */
const NEGATIVE_SPLIT = 0.02;
/** Coefficient of variation of km times above this = uneven. */
const UNEVEN_CV = 0.08;
/** Heart-rate rise first → second half, as a fraction, on a steady run. */
const DRIFT_NOTE = 0.05;
const TONE_ORDER: Readonly<Record<InsightTone, number>> = { warn: 0, note: 1, good: 2 };

function halves<T>(items: readonly T[]): [T[], T[]] {
  const mid = Math.floor(items.length / 2);
  return [items.slice(0, mid), items.slice(items.length - mid)];
}

const mean = (xs: readonly number[]): number =>
  xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;

export interface RunInsightInput {
  effort: CardioEffort;
  bands: readonly PaceBand[] | null;
  hrMax: number | null;
  /** Longest run in the 30 days before this one, km. */
  longestPrior30Km: number | null;
  /** When the run happened. */
  at: Date;
}

export function runInsights({
  effort,
  bands,
  hrMax,
  longestPrior30Km,
  at,
}: RunInsightInput): RunInsight[] {
  if (effort.discipline !== 'running') return [];
  const out: RunInsight[] = [];

  const kmSeconds: number[] = [];
  const kmHrs: number[] = [];
  for (const s of effort.splits) {
    if (Math.abs(s.distanceKm - 1) >= 0.02 || !(s.seconds > 0)) continue;
    kmSeconds.push(s.seconds);
    if (typeof s.avgHr === 'number' && Number.isFinite(s.avgHr) && s.avgHr > 0) {
      kmHrs.push(s.avgHr);
    }
  }

  // Pacing: first half vs second half of the whole kilometres.
  if (kmSeconds.length >= 4) {
    const [first, second] = halves(kmSeconds);
    const firstMean = mean(first);
    if (firstMean > 0) {
      const change = mean(second) / firstMean - 1;
      if (change > POSITIVE_SPLIT) {
        out.push({
          id: 'faded',
          tone: 'note',
          title: 'החצי השני היה איטי יותר',
          body: `הקילומטרים האחרונים היו איטיים בכ-${Math.round(change * 100)}% מהראשונים. בפעם הבאה התחילו לאט יותר — רוב הרצים מסיימים חזק יותר כשהם מתאפקים בהתחלה.`,
        });
      } else if (change < -NEGATIVE_SPLIT) {
        out.push({
          id: 'negative_split',
          tone: 'good',
          title: 'סיום חזק',
          body: 'החצי השני היה מהיר מהראשון. זו בדיוק החלוקה הנכונה של מאמץ.',
        });
      }
    }

    const avg = mean(kmSeconds);
    if (avg > 0 && effort.runType !== 'intervals') {
      let sqDiffSum = 0;
      for (const s of kmSeconds) {
        sqDiffSum += (s - avg) ** 2;
      }
      const cv = Math.sqrt(sqDiffSum / kmSeconds.length) / avg;
      if (cv > UNEVEN_CV) {
        out.push({
          id: 'uneven',
          tone: 'note',
          title: 'קצב לא אחיד',
          body: 'הפער בין הקילומטר המהיר לאיטי גדול. בריצה רציפה נסו להחזיק קצב יציב — זה חוסך אנרגיה. עליות וירידות יכולות להסביר חלק מזה.',
        });
      }
    }
  }

  // Heart-rate drift (aerobic decoupling) — meaningful only on a steady run of
  // 40+ minutes; under 5% is normal (Friel's practitioner rule, unvalidated).
  let hasDriftInsight = false;
  const month = at.getMonth() + 1;
  if (
    kmHrs.length >= 4 &&
    effort.durationSec >= 40 * 60 &&
    effort.runType !== 'intervals' &&
    effort.runType !== 'tempo'
  ) {
    const [firstHr, secondHr] = halves(kmHrs);
    const firstHrMean = mean(firstHr);
    if (firstHrMean > 0) {
      const drift = mean(secondHr) / firstHrMean - 1;
      if (drift > DRIFT_NOTE) {
        hasDriftInsight = true;
        const summer = month >= 5 && month <= 9;
        out.push({
          id: 'drift',
          tone: 'note',
          title: 'הדופק טיפס לאורך הריצה',
          body: summer
            ? `הדופק עלה בכ-${Math.round(drift * 100)}% במחצית השנייה. בחום זה צפוי — הגוף מאבד נוזלים והלב עובד קשה יותר. שתו לפי צמא, ובימים חמים רוצו לפי תחושה ודופק, לא לפי הקצב הרגיל.`
            : `הדופק עלה בכ-${Math.round(drift * 100)}% במחצית השנייה בלי שהקצב עלה. זה סימן שהבסיס האירובי עוד נבנה, או שהקצב היה קצת גבוה לריצה ארוכה — עוד ריצות קלות וארוכות יעזרו.`,
        });
      }
    }
  }

  // Was the "easy" run really easy?
  const secPerKm = effort.distanceKm > 0 ? effort.durationSec / effort.distanceKm : 0;
  const wantedEasy =
    effort.runType === 'easy' || effort.runType === 'recovery' || effort.runType === 'long';
  if (wantedEasy) {
    const byHr = effort.avgHr && hrMax ? effort.avgHr / hrMax : null;
    const tooHard =
      (byHr !== null && byHr >= 0.82) ||
      (byHr === null && bands && secPerKm > 0 && paceEffort(secPerKm, bands) !== 'easy');
    if (tooHard) {
      out.push({
        id: 'easy_too_fast',
        tone: 'warn',
        title: 'הריצה הקלה לא הייתה קלה',
        body: 'הקצב או הדופק היו גבוהים לריצה קלה. ריצות קלות מהירות מדי מעייפות בלי לבנות יותר כושר, ופוגעות באימונים הקשים. כלל אצבע: אם אי אפשר לדבר במשפטים — האטו.',
      });
    }
  }

  // Long-run jump. Against the longest run of the prior 30 days, more than
  // +10% raised injury risk ~1.5–1.6× and more than doubling ~2.3× (Frandsen
  // 2025, 5,205 runners) — a stronger signal than week-to-week mileage.
  if (longestPrior30Km && effort.distanceKm > longestPrior30Km * 1.1) {
    const pct = Math.round((effort.distanceKm / longestPrior30Km - 1) * 100);
    const big = pct > 30;
    out.push({
      id: 'long_jump',
      tone: big ? 'warn' : 'note',
      title: 'קפיצה במרחק',
      body: `ארוכה ב-${pct}% מהריצה הארוכה ביותר בחודש שלפני. ${
        big
          ? 'קפיצה גדולה מגדילה את הסיכון לפציעה. תנו לגוף יומיים קלים, ושימו לב לכאב בשוק, בברך או בכף הרגל.'
          : 'מעל 10% בבת אחת כבר מעלה את הסיכון לפציעה — את הארוכה הבאה הגדילו בהדרגה.'
      }`,
    });
  }

  // Heat, when nothing above already spoke about it.
  if (month >= 6 && month <= 9 && effort.durationSec >= 45 * 60 && !hasDriftInsight) {
    out.push({
      id: 'heat',
      tone: 'note',
      title: 'ריצה בעונה החמה',
      body: 'בקיץ הישראלי רצים מוקדם בבוקר או אחרי השקיעה, ומודדים את המאמץ לפי תחושה ודופק — לא לפי הקצב של החורף. בריצה של יותר משעה קחו מים ושתו לפי צמא.',
    });
  }

  // Only claim "steady" when the splits were there to show it.
  if (out.length === 0 && kmSeconds.length >= 4) {
    out.push({
      id: 'steady',
      tone: 'good',
      title: 'ריצה מסודרת',
      body:
        kmHrs.length >= 4
          ? 'קצב יציב ודופק יציב לאורך כל הדרך. כך נראית ריצה שבונה כושר.'
          : 'קצב יציב לאורך כל הדרך. כך נראית ריצה שבונה כושר.',
    });
  }

  return [...out].sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
}
