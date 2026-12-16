import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  COVERAGE_BADGE_HE,
  COVERAGE_DETAIL_HE,
  type CoverageMode,
} from '../../../services/formCheck/visibilityScope';
import { FormCheckHudBar, type FormCheckHudBarProps } from '../FormCheckHudBar';
import type { LiveTelemetryV4 } from '../liveCameraUtils';

function baseProps(overrides: Partial<FormCheckHudBarProps> = {}): FormCheckHudBarProps {
  return {
    kind: 'squat',
    showDemoPip: true,
    onToggleDemoPip: vi.fn(),
    showAngles: true,
    onToggleAngles: vi.fn(),
    onFlipCamera: vi.fn(),
    ...overrides,
  };
}

describe('FormCheckHudBar', () => {
  it.each<[CoverageMode, string]>([
    ['full', COVERAGE_BADGE_HE.full],
    ['upper_only', COVERAGE_BADGE_HE.upper_only],
    ['lower_only', COVERAGE_BADGE_HE.lower_only],
    ['single_side_left', COVERAGE_BADGE_HE.single_side_left],
    ['single_side_right', COVERAGE_BADGE_HE.single_side_right],
  ])(
    'renders live coverage pill for %s with descriptive Hebrew aria-label',
    (mode, expectedBadge) => {
      render(<FormCheckHudBar {...baseProps({ coverageMode: mode })} />);

      const pill = screen.getByLabelText(COVERAGE_DETAIL_HE[mode]);
      expect(pill).toBeInTheDocument();
      expect(pill).toHaveTextContent(expectedBadge);
      expect(pill.className).toContain('fc-coverage-pill');
    }
  );

  it('hides the coverage pill when coverageMode is minimal or absent', () => {
    const { rerender } = render(<FormCheckHudBar {...baseProps({ coverageMode: 'minimal' })} />);
    expect(screen.queryByLabelText(COVERAGE_DETAIL_HE.minimal)).toBeNull();

    rerender(<FormCheckHudBar {...baseProps({ coverageMode: null })} />);
    expect(document.querySelector('.fc-coverage-pill')).toBeNull();
  });

  it('reads coverageMode and oblique3d from LiveTelemetry and shows active 3D oblique coaching pill', () => {
    const telemetry: LiveTelemetryV4 = {
      depth: 0.9,
      peakDepth: 1.0,
      primaryAngleDeg: 92,
      primaryJointHe: 'ברך',
      activeFaults: [],
      view: 'slant',
      framingReady: true,
      rear: false,
      coverageMode: 'upper_only',
      oblique3d: true,
    };

    render(<FormCheckHudBar {...baseProps({ telemetry })} />);

    const obliquePill = screen.getByLabelText('מעקב תלת־ממדי 3D פעיל בזווית אלכסונית');
    expect(obliquePill).toBeInTheDocument();
    expect(obliquePill).toHaveTextContent('3D');
    expect(obliquePill.className).toContain('fc-hud-pill--oblique3d');
    expect(screen.queryByLabelText(/ספירה בלבד/)).toBeNull();

    const coveragePill = screen.getByLabelText(COVERAGE_DETAIL_HE.upper_only);
    expect(coveragePill).toHaveTextContent('פלג עליון');
  });

  it('keeps legacy count-only 3D aria-label when oblique3d is false', () => {
    render(<FormCheckHudBar {...baseProps({ countOnly: true, oblique3d: false })} />);
    const countOnlyPill = screen.getByLabelText('מעקב תלת־ממד — ספירה בלבד');
    expect(countOnlyPill).toBeInTheDocument();
    expect(countOnlyPill.className).not.toContain('fc-hud-pill--oblique3d');
  });

  it('keeps the 44x44 quick actions row single-row and separated from coverage/telemetry pills', () => {
    const { container } = render(
      <FormCheckHudBar
        {...baseProps({
          view: 'front',
          framingReady: true,
          coverageMode: 'full',
          symmetryPct: 94,
          primaryAngleDeg: 88,
          liveScore: 96,
          showGhost: true,
          onToggleGhost: vi.fn(),
          showBarPath: true,
          onToggleBarPath: vi.fn(),
          canRecord: true,
          recording: false,
          onToggleRecord: vi.fn(),
        })}
      />
    );

    const telemetryRow = container.querySelector('.fc-hud-telemetry-row') as HTMLElement;
    const actionsRow = container.querySelector('.fc-hud-actions-row') as HTMLElement;

    expect(telemetryRow).not.toBeNull();
    expect(actionsRow).not.toBeNull();
    expect(telemetryRow.contains(screen.getByLabelText(COVERAGE_DETAIL_HE.full))).toBe(true);
    expect(actionsRow.contains(screen.getByLabelText(COVERAGE_DETAIL_HE.full))).toBe(false);
    expect(actionsRow.style.flexWrap).toBe('nowrap');
    expect(actionsRow.querySelectorAll('button')).toHaveLength(6);
  });

  it('renders zero-jitter movement phase pill for eccentric/concentric and hides on idle/null', () => {
    const { rerender } = render(<FormCheckHudBar {...baseProps({ movementPhase: 'idle' })} />);
    expect(document.querySelector('[data-movement-phase]')).toBeNull();

    rerender(<FormCheckHudBar {...baseProps({ movementPhase: 'eccentric' })} />);
    const eccPill = screen.getByLabelText('שלב תנועה: ירידה');
    expect(eccPill).toHaveTextContent('ירידה');
    expect(eccPill).toHaveAttribute('data-movement-phase', 'eccentric');
    expect(eccPill.className).toContain('fc-hud-phase--eccentric');

    rerender(
      <FormCheckHudBar
        {...baseProps({
          telemetry: {
            depth: 0.4,
            peakDepth: 1.0,
            primaryAngleDeg: 112,
            primaryJointHe: 'ברך',
            activeFaults: [],
            view: 'side',
            framingReady: true,
            rear: false,
            movementPhase: 'concentric',
          },
        })}
      />
    );
    const conPill = screen.getByLabelText('שלב תנועה: עלייה');
    expect(conPill).toHaveTextContent('עלייה');
    expect(conPill).toHaveAttribute('data-movement-phase', 'concentric');
    expect(conPill.className).toContain('fc-hud-phase--concentric');
  });

  it('renders live VBT fatigue pill only at >= 4 reps with reserve, moderate, and near-failure styling', () => {
    const makeRep = (eccentricMs: number, concentricMs: number) => ({
      faults: [] as const,
      durationS: (eccentricMs + concentricMs) / 1000,
      eccentricMs,
      concentricMs,
      unclear: false,
      judged: true,
    });

    // Fewer than 4 reps: hidden.
    const { rerender } = render(
      <FormCheckHudBar
        {...baseProps({
          reps: [makeRep(1500, 1000), makeRep(1500, 1000), makeRep(1500, 1100)],
        })}
      />
    );
    expect(document.querySelector('[data-vbt-zone]')).toBeNull();

    // Steady tempo (< 15% slowdown): mint reserve pill.
    rerender(
      <FormCheckHudBar
        {...baseProps({
          reps: [
            makeRep(1500, 1000),
            makeRep(1500, 1000),
            makeRep(1500, 1020),
            makeRep(1500, 1040),
          ],
        })}
      />
    );
    const reservePill = document.querySelector('[data-vbt-zone="reserve"]') as HTMLElement;
    expect(reservePill).not.toBeNull();
    expect(reservePill).toHaveTextContent('קצב יציב');
    expect(reservePill.className).toContain('fc-hud-vbt--reserve');

    // Moderate velocity loss (~20%): 1-2 RIR pill.
    rerender(
      <FormCheckHudBar
        {...baseProps({
          reps: [
            makeRep(1500, 1000),
            makeRep(1500, 1000),
            makeRep(1500, 1200),
            makeRep(1500, 1200),
          ],
        })}
      />
    );
    const moderatePill = document.querySelector('[data-vbt-zone="moderate"]') as HTMLElement;
    expect(moderatePill).not.toBeNull();
    expect(moderatePill).toHaveTextContent('−20% · 1–2 RIR');

    // Near failure (>= 30%): amber 0-1 RIR pill.
    rerender(
      <FormCheckHudBar
        {...baseProps({
          reps: [
            makeRep(1500, 1000),
            makeRep(1500, 1000),
            makeRep(1500, 1350),
            makeRep(1500, 1450),
          ],
        })}
      />
    );
    const nearFailPill = document.querySelector('[data-vbt-zone="near-failure"]') as HTMLElement;
    expect(nearFailPill).not.toBeNull();
    expect(nearFailPill).toHaveTextContent('−40% · 0–1 RIR');
    expect(nearFailPill.className).toContain('fc-hud-vbt--near-failure');
  });
});
