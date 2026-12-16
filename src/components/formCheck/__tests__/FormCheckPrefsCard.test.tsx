import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { FormCheckPrefsCard } from '../../../pages/settings/sections/FormCheckPrefsCard';
import {
  readAllCalibrations,
  recordSetCalibration,
} from '../../../services/formCheck/personalCalibration';
import { readFormCheckPrefs, saveFormCheckPrefs } from '../../../services/formCheck/prefs';

const CLEAN_SAMPLE = {
  restAngle: 168,
  bottomAngle: 46,
  avgEccentricMs: 1300,
  avgConcentricMs: 950,
  cleanReps: 5,
};

beforeEach(() => {
  localStorage.clear();
});

describe('FormCheckPrefsCard', () => {
  it('toggles high-accuracy pose quality and hands-free 3-2-1 start and persists to prefs', async () => {
    saveFormCheckPrefs({ poseQuality: 'accurate', handsFree: false });
    render(<FormCheckPrefsCard />);

    const qualitySwitch = screen.getByRole('switch', {
      name: 'מצב דיוק גבוה (זיהוי משופר עם משקולות)',
    });
    const handsFreeSwitch = screen.getByRole('switch', {
      name: 'התחלה אוטומטית (3–2–1)',
    });

    expect(qualitySwitch).toHaveAttribute('aria-checked', 'true');
    expect(handsFreeSwitch).toHaveAttribute('aria-checked', 'false');

    await userEvent.click(qualitySwitch);
    await userEvent.click(handsFreeSwitch);

    expect(qualitySwitch).toHaveAttribute('aria-checked', 'false');
    expect(handsFreeSwitch).toHaveAttribute('aria-checked', 'true');
    expect(readFormCheckPrefs()).toMatchObject({
      poseQuality: 'fast',
      handsFree: true,
    });
  });

  it('shows empty calibration helper when uncalibrated and hides reset button', () => {
    render(<FormCheckPrefsCard />);
    expect(screen.getByText('יישמר אוטומטית אחרי סט נקי')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /איפוס/ })).toBeNull();
  });

  it('displays calibrated exercise count and resets all calibrations on click', async () => {
    recordSetCalibration('bench', CLEAN_SAMPLE);
    recordSetCalibration('squat', CLEAN_SAMPLE);

    render(<FormCheckPrefsCard />);
    expect(screen.getByText('כיול אישי: 2 תרגילים')).toBeInTheDocument();

    const resetBtn = screen.getByRole('button', { name: /איפוס/ });
    expect(resetBtn.className).toContain('min-h-[44px]');

    await userEvent.click(resetBtn);

    expect(Object.keys(readAllCalibrations())).toHaveLength(0);
    expect(screen.getByText('יישמר אוטומטית אחרי סט נקי')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /איפוס/ })).toBeNull();
  });

  it('uses singular Hebrew copy when exactly one exercise is calibrated', () => {
    recordSetCalibration('bench', CLEAN_SAMPLE);
    render(<FormCheckPrefsCard />);
    expect(screen.getByText('כיול אישי: תרגיל אחד')).toBeInTheDocument();
  });

  it('displays per-exercise calibration chips and resets a single exercise without clearing others', async () => {
    recordSetCalibration('bench', CLEAN_SAMPLE, '2026-12-15T10:00:00.000Z');
    recordSetCalibration('bench', CLEAN_SAMPLE, '2026-12-16T10:00:00.000Z');
    recordSetCalibration('squat', CLEAN_SAMPLE, '2026-12-14T10:00:00.000Z');

    render(<FormCheckPrefsCard />);
    expect(screen.getByText('כיול אישי: 2 תרגילים')).toBeInTheDocument();

    const list = screen.getByRole('list', { name: 'תרגילים מכוילים אישית' });
    expect(list).toHaveTextContent('לחיצת חזה');
    expect(list).toHaveTextContent('2 סטים');
    expect(list).toHaveTextContent('סקוואט');
    expect(list).toHaveTextContent('סט אחד');

    const removeBenchBtn = screen.getByRole('button', { name: 'הסרת כיול אישי: לחיצת חזה' });
    expect(removeBenchBtn.className).toContain('min-h-[44px]');

    await userEvent.click(removeBenchBtn);

    const remaining = readAllCalibrations();
    expect(remaining.bench).toBeUndefined();
    expect(remaining.squat).toBeDefined();
    expect(screen.getByText('כיול אישי: תרגיל אחד')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'הסרת כיול אישי: לחיצת חזה' })).toBeNull();
    expect(screen.getByRole('button', { name: 'הסרת כיול אישי: סקוואט' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'הסרת כיול אישי: סקוואט' }));
    expect(Object.keys(readAllCalibrations())).toHaveLength(0);
    expect(screen.getByText('יישמר אוטומטית אחרי סט נקי')).toBeInTheDocument();
  });
});
