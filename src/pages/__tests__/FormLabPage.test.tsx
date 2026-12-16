import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PARTIAL_BODY_BADGE_HE,
  SUPPORTED_EXERCISES,
} from '../../components/formCheck/formLab/formLabCatalog';
import { FORM_CHECK_HISTORY_KEY, saveFormCheck } from '../../services/formCheck/history';
import { SUPPORTED_EXERCISE_COUNT } from '../../services/formCheck/moves';
import {
  clearPersonalCalibration,
  readAllCalibrations,
  recordSetCalibration,
} from '../../services/formCheck/personalCalibration';
import { RULE } from '../../services/formCheck/rules';
import FormLabPage from '../FormLabPage';

interface MockOverlayProps {
  isOpen: boolean;
  initialTab?: 'live' | 'video';
  exerciseName: string;
  kind: string | null;
  canLog: boolean;
  onClose: () => void;
}

const { overlaySpy } = vi.hoisted(() => ({
  overlaySpy: vi.fn<[MockOverlayProps], void>(),
}));

vi.mock('../../components/formCheck/FormCheckOverlay', () => {
  const MockOverlay = (props: MockOverlayProps) => {
    overlaySpy(props);
    if (!props.isOpen) return null;
    return (
      <div
        data-testid="mock-form-check-overlay"
        data-initial-tab={props.initialTab ?? 'live'}
        data-exercise-name={props.exerciseName}
        data-kind={props.kind ?? ''}
        data-can-log={String(props.canLog)}
      >
        <button type="button" onClick={props.onClose}>
          סגירת שכבת מצלמה
        </button>
      </div>
    );
  };
  return { default: MockOverlay, FormCheckOverlay: MockOverlay };
});

function AiCoachProbe() {
  const location = useLocation();
  const prefill = (location.state as { prefill?: string } | null)?.prefill ?? '';
  return (
    <div data-testid="ai-coach-destination" data-prefill={prefill}>
      {prefill}
    </div>
  );
}

function renderFormLab(initialEntry = '/form-lab') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/form-lab" element={<FormLabPage />} />
        <Route path="/ai-coach" element={<AiCoachProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('FormLabPage', () => {
  const originalDir = document.dir;

  beforeEach(() => {
    document.dir = 'rtl';
    localStorage.clear();
    overlaySpy.mockClear();
  });

  afterEach(() => {
    cleanup();
    document.dir = originalDir;
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('renders atmospheric deep-teal hero, default Squat stage with ExerciseFormGuide, and RTL tabs', () => {
    const { container } = renderFormLab();

    // Layout contracts: paired dvh fallback + single .page-shell + deep-teal readiness atmo
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toContain('min-h-screen');
    expect(root.className).toContain('min-h-[100dvh]');
    expect(container.querySelectorAll('.page-shell')).toHaveLength(1);
    const header = container.querySelector('header[data-atmo="readiness"]') as HTMLElement;
    expect(header).not.toBeNull();

    // Hero copy & dynamic supported exercise count badge (267+ catalog exercises)
    expect(screen.getByRole('heading', { level: 1, name: 'מעבדת טכניקה' })).toBeInTheDocument();
    expect(screen.getByText(/צילום חי או ניתוח סרטון מהגלריה/)).toBeInTheDocument();
    expect(SUPPORTED_EXERCISES.length).toBeGreaterThanOrEqual(SUPPORTED_EXERCISE_COUNT);
    expect(within(header).getByText(String(SUPPORTED_EXERCISES.length))).toBeInTheDocument();

    // Default Squat selection + partial-body capability badge + interactive biomechanical guide
    const stage = screen.getByRole('region', { name: 'תרגיל נבחר לתרגול' });
    expect(within(stage).getByRole('heading', { level: 2, name: 'סקוואט' })).toBeInTheDocument();
    expect(within(stage).getByText('Back Squat')).toBeInTheDocument();
    expect(within(stage).getByText(PARTIAL_BODY_BADGE_HE.full)).toBeInTheDocument();
    expect(within(stage).getByRole('img', { name: 'הדגמת תנועה של סקוואט' })).toBeInTheDocument();
    expect(within(stage).getByText('איך לבצע נכון')).toBeInTheDocument();

    // Segmented tabs start on Practice and support RTL arrow-key navigation
    const practiceTab = screen.getByRole('tab', { name: /תרגול ובדיקה/ });
    const historyTab = screen.getByRole('tab', { name: /היסטוריית טכניקה/ });
    expect(practiceTab).toHaveAttribute('aria-selected', 'true');
    expect(historyTab).toHaveAttribute('aria-selected', 'false');

    fireEvent.keyDown(practiceTab, { key: 'ArrowLeft' });
    expect(historyTab).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(historyTab, { key: 'ArrowRight' });
    expect(practiceTab).toHaveAttribute('aria-selected', 'true');
  });

  it('pre-selects the exercise from the ?exercise= deep link query parameter', () => {
    renderFormLab(
      '/form-lab?exercise=%D7%9C%D7%97%D7%99%D7%A6%D7%AA%20%D7%97%D7%96%D7%94%20%7C%20Bench%20Press'
    );

    const stage = screen.getByRole('region', { name: 'תרגיל נבחר לתרגול' });
    expect(within(stage).getByRole('heading', { level: 2, name: 'לחיצת חזה' })).toBeInTheDocument();
    expect(within(stage).getByText('Bench Press')).toBeInTheDocument();
    expect(
      within(stage).getByRole('img', { name: 'הדגמת תנועה של לחיצת חזה' })
    ).toBeInTheDocument();
  });

  it('resolves non-exact ?exercise= deep links by English name or Hebrew alias', () => {
    renderFormLab('/form-lab?exercise=Push%20Up');

    const stage = screen.getByRole('region', { name: 'תרגיל נבחר לתרגול' });
    expect(within(stage).getByText('Push Up')).toBeInTheDocument();
    expect(
      within(stage).getByRole('img', { name: 'הדגמת תנועה של שכיבות סמיכה' })
    ).toBeInTheDocument();
  });

  it('searches, filters by muscle category, resets empty searches, and selects exercises', () => {
    renderFormLab();

    const searchInput = screen.getByLabelText('חיפוש תרגיל');
    expect(searchInput).toBeInTheDocument();

    // Filter by category chip ("ליבה")
    fireEvent.click(screen.getByRole('button', { name: 'ליבה' }));
    const browser = screen.getByRole('region', { name: 'דפדפן תרגילים נתמכי מצלמה' });
    expect(within(browser).getByText('Plank')).toBeInTheDocument();
    expect(within(browser).queryByText('Back Squat')).not.toBeInTheDocument();

    // Instant search within category
    fireEvent.change(searchInput, { target: { value: 'Side Plank' } });
    expect(within(browser).getByText('Side Plank')).toBeInTheDocument();
    expect(within(browser).queryByText('Hanging Leg Raise')).not.toBeInTheDocument();

    // Selecting an exercise card updates the preview stage
    fireEvent.click(within(browser).getByRole('button', { name: /Side Plank/ }));
    const stage = screen.getByRole('region', { name: 'תרגיל נבחר לתרגול' });
    expect(within(stage).getByText('Side Plank')).toBeInTheDocument();

    // Composed empty state when query matches nothing + reset button restores catalog
    fireEvent.change(searchInput, { target: { value: 'תרגיל שלא קיים בכלל' } });
    expect(screen.getByText('לא נמצאו תרגילים תואמים')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'איפוס חיפוש וסינון' }));
    expect(within(browser).getByText('Back Squat')).toBeInTheDocument();
  });

  it('offers Smart-Match custom exercise card for custom gym variations and launches Practice Stage in 1 tap', async () => {
    renderFormLab();

    const searchInput = screen.getByLabelText('חיפוש תרגיל');
    fireEvent.change(searchInput, { target: { value: 'סקוואט בולגרי עם משקולות יד' } });

    const browser = screen.getByRole('region', { name: 'דפדפן תרגילים נתמכי מצלמה' });
    expect(within(browser).getByText('זוהה אוטומטית')).toBeInTheDocument();
    expect(within(browser).getByText('סקוואט בולגרי עם משקולות יד')).toBeInTheDocument();
    expect(within(browser).getByText(/תבנית מעקב:/)).toBeInTheDocument();
    expect(within(browser).getByText('משקולות יד')).toBeInTheDocument();

    fireEvent.click(within(browser).getByRole('button', { name: 'תרגול במצלמה' }));

    const stage = screen.getByRole('region', { name: 'תרגיל נבחר לתרגול' });
    expect(
      within(stage).getByRole('heading', { level: 2, name: 'סקוואט בולגרי עם משקולות יד' })
    ).toBeInTheDocument();
    expect(within(stage).getByText('משקולות יד')).toBeInTheDocument();
    expect(within(stage).getByText(PARTIAL_BODY_BADGE_HE.full)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'הפעלת מצלמה חיה' }));
    const liveOverlay = await screen.findByTestId('mock-form-check-overlay', undefined, {
      timeout: 10000,
    });
    expect(liveOverlay).toHaveAttribute('data-exercise-name', 'סקוואט בולגרי עם משקולות יד');
    expect(liveOverlay).toHaveAttribute('data-kind', 'split');
  }, 15_000);

  it('opens FormCheckOverlay in live and gallery video modes and refreshes history on close', async () => {
    renderFormLab();

    // Open in Live Camera mode
    fireEvent.click(screen.getByRole('button', { name: 'הפעלת מצלמה חיה' }));
    const liveOverlay = await screen.findByTestId('mock-form-check-overlay', undefined, {
      timeout: 10000,
    });
    expect(liveOverlay).toHaveAttribute('data-initial-tab', 'live');
    expect(liveOverlay).toHaveAttribute('data-exercise-name', 'סקוואט | Back Squat');
    expect(liveOverlay).toHaveAttribute('data-kind', 'squat');
    expect(liveOverlay).toHaveAttribute('data-can-log', 'false');

    // Simulate a form check recorded during the camera session before closing
    saveFormCheck({
      at: '2026-12-15T18:00:00.000Z',
      exercise: 'סקוואט',
      source: 'live',
      reps: 5,
      result: '5 חזרות, כולן טובות',
      faults: [],
      repFaults: [[], [], [], [], []],
      repS: [2.0, 2.0, 2.0, 2.0, 2.0],
      judged: true,
    });

    fireEvent.click(screen.getByRole('button', { name: 'סגירת שכבת מצלמה' }));
    await waitFor(
      () => {
        expect(screen.queryByTestId('mock-form-check-overlay')).not.toBeInTheDocument();
      },
      { timeout: 10000 }
    );

    // Closing overlay refreshes history count & average score immediately
    expect(screen.getByRole('tab', { name: /היסטוריית טכניקה/ })).toHaveTextContent('1');
    expect(screen.getByLabelText('דיוק טכניקה ממוצע: 100 אחוז')).toBeInTheDocument();

    // Open in Gallery Video mode
    fireEvent.click(screen.getByRole('button', { name: 'ניתוח סרטון מהגלריה' }));
    const videoOverlay = await screen.findByTestId('mock-form-check-overlay', undefined, {
      timeout: 10000,
    });
    expect(videoOverlay).toHaveAttribute('data-initial-tab', 'video');
  }, 15_000);

  it('shows composed Hebrew empty state in History tab when no checks exist and jumps back to Practice', () => {
    renderFormLab();

    fireEvent.click(screen.getByRole('tab', { name: /היסטוריית טכניקה/ }));

    expect(screen.getByText('עדיין אין בדיקות טכניקה שמורות')).toBeInTheDocument();
    const startBtn = screen.getByRole('button', { name: 'התחלת בדיקת טכניקה ראשונה' });
    fireEvent.click(startBtn);

    expect(screen.getByRole('tab', { name: /תרגול ובדיקה/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  });

  it('renders History summary metrics, trend cards, recurring faults, RTL bar, practice again, and AI coach link', () => {
    // Seed 2 improving Squat sets (first with depth faults, second clean) + 2 declining Push Up sets
    saveFormCheck({
      at: '2026-12-10T10:00:00.000Z',
      exercise: 'סקוואט | Back Squat',
      source: 'live',
      reps: 4,
      result: '4 חזרות. בחזרות 1, 2 ו־3: לא עמוק',
      faults: ['depth'],
      repFaults: [['depth'], ['depth'], ['depth'], []],
      repS: [2.0, 2.0, 2.0, 2.0],
      judged: true,
    });
    saveFormCheck({
      at: '2026-12-14T10:00:00.000Z',
      exercise: 'סקוואט',
      source: 'live',
      reps: 4,
      result: '4 חזרות, כולן טובות',
      faults: [],
      repFaults: [[], [], [], []],
      repS: [2.0, 2.0, 2.0, 2.0],
      judged: true,
    });
    saveFormCheck({
      at: '2026-12-11T10:00:00.000Z',
      exercise: 'שכיבות סמיכה | Push Up',
      source: 'live',
      reps: 4,
      result: '4 חזרות, כולן טובות',
      faults: [],
      repFaults: [[], [], [], []],
      repS: [1.5, 1.5, 1.5, 1.5],
      judged: true,
    });
    saveFormCheck({
      at: '2026-12-15T10:00:00.000Z',
      exercise: 'שכיבות סמיכה | Push Up',
      source: 'live',
      reps: 4,
      result: '4 חזרות. בחזרות 1, 2, 3 ו־4: גב שוקע',
      faults: ['sag'],
      repFaults: [['sag'], ['sag'], ['sag'], ['sag']],
      repS: [1.5, 1.5, 1.5, 1.5],
      judged: true,
    });

    expect(localStorage.getItem(FORM_CHECK_HISTORY_KEY)).not.toBeNull();

    renderFormLab();

    // Tab badge displays total filmed sets count (4)
    const historyTab = screen.getByRole('tab', { name: /היסטוריית טכניקה/ });
    expect(historyTab).toHaveTextContent('4');

    // Switch to History tab
    fireEvent.click(historyTab);

    // Summary metrics tray
    const summaryRegion = screen.getByRole('region', { name: 'סיכום בדיקות טכניקה' });
    expect(within(summaryRegion).getByText('סטים שצולמו')).toBeInTheDocument();
    expect(within(summaryRegion).getByText('4')).toBeInTheDocument();
    expect(within(summaryRegion).getByText('דיוק ממוצע')).toBeInTheDocument();
    expect(within(summaryRegion).getByText('חזרות נקיות')).toBeInTheDocument();

    // Per-exercise trend cards: Squat improving + depth fault; Push Up declining + sag fault + fix drills
    expect(screen.getByText('במגמת שיפור')).toBeInTheDocument();
    expect(screen.getByText('דורש תשומת לב')).toBeInTheDocument();
    expect(screen.getByText(RULE.depth.name)).toBeInTheDocument();
    expect(screen.getByText(RULE.depth.why)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(RULE.depth.fix))).toBeInTheDocument();
    expect(screen.getByText(RULE.sag.name)).toBeInTheDocument();
    expect(screen.getByText(RULE.sag.why)).toBeInTheDocument();
    expect(screen.getByText(new RegExp(RULE.sag.fix))).toBeInTheDocument();

    // GPU-scaled RTL accuracy bar uses logical inline-start transform origin token
    const squatBar = screen.getByTestId('trend-bar-סקוואט');
    expect(squatBar.style.transformOrigin).toBe('var(--progress-fill-origin-inline-start)');
    expect(squatBar.style.transform).toContain('scaleX(');

    // 1-tap "תרגול חוזר" on Push Up switches to Practice tab with Push Up selected
    const trendRegion = screen.getByRole('region', { name: 'מגמות דיוק לפי תרגיל' });
    const pushUpArticle = within(trendRegion)
      .getByRole('heading', { level: 3, name: 'שכיבות סמיכה' })
      .closest('article')!;

    fireEvent.click(within(pushUpArticle).getByRole('button', { name: 'תרגול חוזר' }));
    expect(screen.getByRole('tab', { name: /תרגול ובדיקה/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    const stage = screen.getByRole('region', { name: 'תרגיל נבחר לתרגול' });
    expect(within(stage).getByText('Push Up')).toBeInTheDocument();

    // Switch back to History tab and click "שאל את מאמן ה־AI" on Push Up card
    fireEvent.click(screen.getByRole('tab', { name: /היסטוריית טכניקה/ }));
    const trendRegionAgain = screen.getByRole('region', { name: 'מגמות דיוק לפי תרגיל' });
    const pushUpArticleAgain = within(trendRegionAgain)
      .getByRole('heading', { level: 3, name: 'שכיבות סמיכה' })
      .closest('article')!;

    fireEvent.click(within(pushUpArticleAgain).getByRole('button', { name: 'שאלו את מאמן ה־AI' }));

    const coachDest = screen.getByTestId('ai-coach-destination');
    expect(coachDest).toBeInTheDocument();
    expect(coachDest.dataset.prefill).toContain('שכיבות סמיכה');
    expect(coachDest.dataset.prefill).toContain(RULE.sag.name);
  });

  it('surfaces personal calibration badges on the Practice Stage and exercise picker and refreshes on overlay close', async () => {
    clearPersonalCalibration();
    renderFormLab();

    const stage = screen.getByRole('region', { name: 'תרגיל נבחר לתרגול' });
    expect(within(stage).queryByText(/מכויל אישית/)).toBeNull();

    // Open overlay, record a personal calibration during the session, then close
    fireEvent.click(screen.getByRole('button', { name: 'הפעלת מצלמה חיה' }));
    await screen.findByTestId('mock-form-check-overlay', undefined, { timeout: 10000 });

    recordSetCalibration('squat', {
      restAngle: 170,
      bottomAngle: 88,
      avgEccentricMs: 1400,
      avgConcentricMs: 950,
      cleanReps: 5,
    });

    fireEvent.click(screen.getByRole('button', { name: 'סגירת שכבת מצלמה' }));
    await waitFor(() => {
      expect(screen.queryByTestId('mock-form-check-overlay')).not.toBeInTheDocument();
    });

    expect(within(stage).getByText('מכויל אישית (סט אחד)')).toBeInTheDocument();
    const browser = screen.getByRole('region', { name: 'דפדפן תרגילים נתמכי מצלמה' });
    expect(within(browser).getAllByText('מכויל אישית').length).toBeGreaterThan(0);
    clearPersonalCalibration();
  }, 15_000);

  it('filters exercise picker by calibrated exercises and resets single calibration from Practice Stage', () => {
    clearPersonalCalibration();

    // Without calibrations, the "מכויל אישית" quick filter chip is hidden
    const emptyView = renderFormLab();
    const emptyBrowser = screen.getByRole('region', { name: 'דפדפן תרגילים נתמכי מצלמה' });
    expect(within(emptyBrowser).queryByRole('button', { name: 'מכויל אישית' })).toBeNull();
    emptyView.unmount();

    // Seed calibrations for squat and bench
    recordSetCalibration('squat', {
      restAngle: 170,
      bottomAngle: 88,
      avgEccentricMs: 1600,
      avgConcentricMs: 900,
      cleanReps: 5,
    });
    recordSetCalibration('bench', {
      restAngle: 168,
      bottomAngle: 46,
      avgEccentricMs: 1400,
      avgConcentricMs: 1000,
      cleanReps: 5,
    });

    renderFormLab();

    const stage = screen.getByRole('region', { name: 'תרגיל נבחר לתרגול' });
    expect(within(stage).getByText('1.6↓ · 0.9↑')).toBeInTheDocument();

    // Quick filter chip shows only calibrated exercises
    const browser = screen.getByRole('region', { name: 'דפדפן תרגילים נתמכי מצלמה' });
    const calFilterBtn = within(browser).getByRole('button', { name: 'מכויל אישית' });
    expect(calFilterBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(calFilterBtn);
    expect(calFilterBtn).toHaveAttribute('aria-pressed', 'true');
    expect(within(browser).getByText('Back Squat')).toBeInTheDocument();
    expect(within(browser).getByText('Bench Press')).toBeInTheDocument();
    expect(within(browser).queryByText('Plank')).not.toBeInTheDocument();

    // Reset calibration for Squat directly from Practice Stage without affecting Bench
    fireEvent.click(within(stage).getByRole('button', { name: 'איפוס כיול: סקוואט' }));

    const remaining = readAllCalibrations();
    expect(remaining.squat).toBeUndefined();
    expect(remaining.bench).toBeDefined();
    expect(within(stage).queryByText(/מכויל אישית/)).toBeNull();
    expect(within(stage).queryByRole('button', { name: /איפוס כיול/ })).toBeNull();
    expect(within(browser).queryByText('Back Squat')).not.toBeInTheDocument();
    expect(within(browser).getByText('Bench Press')).toBeInTheDocument();

    clearPersonalCalibration();
  });
});
