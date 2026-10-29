import { useEffect, useState } from 'react';
import { getBodyWeightKg } from '../../services/bodyWeightReader';
import { readAthleteProfile } from '../../services/intelligence/profile';
import { logger } from '../../utils/logger';

/**
 * Body weight for calorie estimates: the latest weigh-in, else the profile
 * weight, else null (calories are then not shown rather than guessed). The
 * precedence lives in services/bodyWeightReader; this hook only seeds the first
 * render from the profile (kept equal to the latest weigh-in) and settles on the
 * reader's answer.
 */
export function useBodyWeightKg(): number | null {
  const [weightKg, setWeightKg] = useState<number | null>(() => readAthleteProfile().weightKg);

  useEffect(() => {
    let cancelled = false;
    getBodyWeightKg()
      .then((kg) => {
        if (!cancelled) setWeightKg(kg);
      })
      .catch((err: unknown) => logger.app.warn('cardio: body weight unavailable', err));
    return () => {
      cancelled = true;
    };
  }, []);

  return weightKg;
}
