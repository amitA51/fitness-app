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
});
