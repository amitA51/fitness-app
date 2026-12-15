// ============================================================================
// SettingsToggle — theme-token contrast & GPU RTL travel regression tests
// ============================================================================
// This is the toggle that actually ships (ThemeSection, NotificationsSection,
// WorkoutPrefsSection, SettingsPrimitives, ProfileEditSection). Its track
// border and OFF knob were both --fs-primary, which does NOT invert (#16292d
// light -> #0a0a0a dark), so in dark they painted #0a0a0a on the #262626 OFF
// track = 1.31:1: no visible edge, no visible knob.
//
// An identical fix once landed on a near-duplicate component that nothing
// rendered, which is why the live defect survived. These tests pin the live
// component AND verify the CSS tokens in `tokens.css` across all themes:
//
//   1. track border   was var(--fs-primary) -> 1.31:1 on the OFF fill (dark)
//   2. OFF knob       was var(--fs-primary) -> 1.31:1 on the OFF fill (dark)
//   3. ON track fill  uses var(--toggle-track-on, var(--fs-accent)), declared
//                     in :root (#43c7a5), html.dark (#318d78 = accent x 0.64 ->
//                     3.54:1 vs --fs-ink), and html.high-contrast (#8efad8 ->
//                     16.82:1 vs --fs-surface knob & card) so light, dark, and
//                     high-contrast resolve via CSS with zero MutationObserver.
// ============================================================================

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SettingsToggle, trackBackground } from '../SettingsToggle';

const TOKENS = readFileSync(join(__dirname, '../../../styles/tokens.css'), 'utf8');
const TRACK_ON_TOKEN = 'var(--toggle-track-on, var(--fs-accent))';
const WCAG_NON_TEXT_FLOOR = 3;

/** Every top-level declaration body belonging to `selector`, joined (handles
 *  comma-separated selector lists like `html.high-contrast, html.a11y-contrast-high`). */
function themeBlock(selector: string): string {
  const stripped = TOKENS.replace(/\/\*[\s\S]*?\*\//g, '');
  const bodies: string[] = [];
  let depth = 0;
  let headerStart = 0;
  let blockStart = -1;
  let blockMatches = false;

  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];
    if (ch === '{') {
      if (depth === 0) {
        const header = stripped.slice(headerStart, i).trim();
        if (!header.startsWith('@')) {
          const selectors = header
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          blockMatches = selectors.includes(selector);
        } else {
          blockMatches = false;
        }
        blockStart = i + 1;
      }
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        if (blockMatches && blockStart !== -1) {
          bodies.push(stripped.slice(blockStart, i));
        }
        blockStart = -1;
        blockMatches = false;
        headerStart = i + 1;
      }
    } else if (ch === ';' && depth === 0) {
      headerStart = i + 1;
    }
  }

  expect(bodies.length, `no ${selector} block in tokens.css`).toBeGreaterThan(0);
  return bodies.join('\n');
}

function declaration(block: string, token: string): string | null {
  const match = new RegExp(`(?:^|[\\s;])${token}:\\s*([^;]+);`).exec(block);
  return match?.[1]?.trim() ?? null;
}

/** Resolve `token` (following `var(--other)` aliases) inside the SAME theme block. */
function resolveInBlock(selector: string, token: string): string {
  const block = themeBlock(selector);
  let current = declaration(block, token);
  expect(current, `${token} is not declared in ${selector}`).not.toBeNull();
  for (let hop = 0; hop < 4; hop++) {
    const alias = /^var\(\s*(--[\w-]+)\s*\)$/.exec(current as string);
    const nextToken = alias?.[1];
    if (!nextToken) return current as string;
    current = declaration(block, nextToken);
    expect(current, `${nextToken} referenced by ${token} is missing in ${selector}`).not.toBeNull();
  }
  return current as string;
}

type Rgb = [number, number, number];

function parseHex(hex: string): Rgb {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  expect(match, `expected 6-digit hex color, got ${hex}`).not.toBeNull();
  const n = Number.parseInt((match as RegExpExecArray)[1] as string, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = luminance(parseHex(hexA));
  const l2 = luminance(parseHex(hexB));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const partsOf = (container: HTMLElement): { track: HTMLElement; knob: HTMLElement } => {
  const visual = container.querySelector<HTMLElement>('span[aria-hidden="true"]');
  if (!visual) throw new Error('visual track wrapper not found');
  const [track, knob] = Array.from(visual.children) as HTMLElement[];
  if (!track || !knob) throw new Error('track/knob not found');
  return { track, knob };
};

/** jsdom may expose an inline `background` as the shorthand, the longhand, or
 *  only on the style attribute — and normalizes hex to rgb(). Accept any form. */
const fillOf = (el: HTMLElement): string =>
  `${el.style.background} ${el.style.backgroundColor} ${el.getAttribute('style') ?? ''}`;

const expectFill = (el: HTMLElement, ...accepted: string[]) => {
  const actual = fillOf(el);
  expect(accepted.some((form) => actual.includes(form))).toBe(true);
};

afterEach(() => {
  document.documentElement.classList.remove('dark', 'high-contrast', 'a11y-contrast-high');
});

describe('SettingsToggle dark-mode contrast', () => {
  describe('track border (defect 1)', () => {
    it('uses the inverting --fs-ink, never the non-inverting --fs-primary', () => {
      const { container } = render(
        <SettingsToggle checked={false} onChange={() => {}} label="מצב כהה" />
      );

      const { border } = partsOf(container).track.style;
      expect(border).toBe('2px solid var(--fs-ink)');
      expect(border).not.toContain('--fs-primary');
    });

    it('keeps the border when checked, so the ON track still has an edge', () => {
      const { container } = render(<SettingsToggle checked onChange={() => {}} label="מצב כהה" />);

      expect(partsOf(container).track.style.border).toBe('2px solid var(--fs-ink)');
    });
  });

  describe('knob (defect 2)', () => {
    it('uses --fs-ink when OFF — --fs-primary made it vanish in dark', () => {
      const { container } = render(
        <SettingsToggle checked={false} onChange={() => {}} label="מצב כהה" />
      );

      const { knob } = partsOf(container);
      expectFill(knob, 'var(--fs-ink)');
      expect(fillOf(knob)).not.toContain('--fs-primary');
    });

    it('uses --toggle-knob-on when ON so Obsidian Dark renders a crisp white thumb while HC flips to black', () => {
      const { container } = render(<SettingsToggle checked onChange={() => {}} label="מצב כהה" />);

      expectFill(partsOf(container).knob, 'var(--toggle-knob-on, #ffffff)');
      expect(resolveInBlock(':root', '--toggle-knob-on').toLowerCase()).toBe('#ffffff');
      expect(resolveInBlock('html.dark', '--toggle-knob-on').toLowerCase()).toBe('#ffffff');
      expect(resolveInBlock('html.high-contrast', '--toggle-knob-on').toLowerCase()).toBe(
        '#000000'
      );
    });
  });

  describe('checked track fill (defect 3)', () => {
    it('returns the --toggle-track-on CSS token when checked across themes', () => {
      expect(trackBackground(true, false)).toBe(TRACK_ON_TOKEN);
      expect(trackBackground(true, true)).toBe(TRACK_ON_TOKEN);
      expect(trackBackground(true)).toBe(TRACK_ON_TOKEN);
    });

    it('uses the resting mint token in light mode and clears 3:1 against --fs-ink', () => {
      expect(declaration(themeBlock(':root'), '--toggle-track-on')).toBe('var(--fs-accent)');
      const onFill = resolveInBlock(':root', '--toggle-track-on');
      const offFill = resolveInBlock(':root', '--fs-surface-2');
      const ink = resolveInBlock(':root', '--fs-ink');

      expect(contrastRatio(ink, onFill)).toBeGreaterThanOrEqual(WCAG_NON_TEXT_FLOOR);
      expect(contrastRatio(ink, offFill)).toBeGreaterThanOrEqual(WCAG_NON_TEXT_FLOOR);
    });

    it('uses a deeper mint in dark mode so border, ON knob, and OFF track all clear 3:1', () => {
      const darkOn = resolveInBlock('html.dark', '--toggle-track-on');
      const darkOnKnob = resolveInBlock('html.dark', '--toggle-knob-on');
      const darkOff = resolveInBlock('html.dark', '--fs-surface-2');
      const darkInk = resolveInBlock('html.dark', '--fs-ink');
      const darkSurface = resolveInBlock('html.dark', '--fs-surface');

      // #4ddcbb scaled 0.64 per channel — bright #4ddcbb left the edge at 1.50:1; #318d78 gives 3.54:1
      // against --fs-ink and 4.03:1 against the pure white #ffffff ON knob.
      expect(darkOn.toLowerCase()).toBe('#318d78');
      expect(darkOnKnob.toLowerCase()).toBe('#ffffff');
      expect(contrastRatio(darkOnKnob, darkOn)).toBeGreaterThanOrEqual(WCAG_NON_TEXT_FLOOR);
      expect(contrastRatio(darkInk, darkOn)).toBeGreaterThanOrEqual(WCAG_NON_TEXT_FLOOR);
      expect(contrastRatio(darkSurface, darkOn)).toBeGreaterThanOrEqual(WCAG_NON_TEXT_FLOOR);
      expect(contrastRatio(darkOn, darkOff)).toBeGreaterThanOrEqual(WCAG_NON_TEXT_FLOOR);
      expect(contrastRatio(darkInk, darkOff)).toBeGreaterThanOrEqual(WCAG_NON_TEXT_FLOOR);
    });

    it('keeps dark --toggle-track-on in the --fs-accent hue (scaled per channel, not a third hue)', () => {
      const [r, g, b] = parseHex(resolveInBlock('html.dark', '--toggle-track-on'));
      const [ar, ag, ab] = parseHex(resolveInBlock('html.dark', '--fs-accent'));

      // Channel ratios are preserved => hue and saturation are unchanged.
      expect(r / g).toBeCloseTo(ar / ag, 2);
      expect(b / g).toBeCloseTo(ab / ag, 2);
      // ...and the value genuinely dropped.
      expect(g).toBeLessThan(ag);
    });

    it('declares --toggle-track-on in high-contrast blocks and clears 3:1 on black surfaces', () => {
      for (const selector of ['html.high-contrast', 'html.a11y-contrast-high']) {
        const hcOn = resolveInBlock(selector, '--toggle-track-on');
        const hcOnKnob = resolveInBlock(selector, '--toggle-knob-on');
        const hcOff = resolveInBlock(selector, '--fs-surface-2');
        const hcInk = resolveInBlock(selector, '--fs-ink');
        const hcSurface = resolveInBlock(selector, '--fs-surface');

        expect(contrastRatio(hcOnKnob, hcOn)).toBeGreaterThanOrEqual(WCAG_NON_TEXT_FLOOR);
        expect(contrastRatio(hcSurface, hcOn)).toBeGreaterThanOrEqual(WCAG_NON_TEXT_FLOOR);
        expect(contrastRatio(hcOn, hcOff)).toBeGreaterThanOrEqual(WCAG_NON_TEXT_FLOOR);
        expect(contrastRatio(hcInk, hcOff)).toBeGreaterThanOrEqual(WCAG_NON_TEXT_FLOOR);
      }
    });

    it('uses the same OFF fill in both themes', () => {
      expect(trackBackground(false, false)).toBe('var(--fs-surface-2)');
      expect(trackBackground(false, true)).toBe('var(--fs-surface-2)');
    });
  });

  describe('CSS-token theme reactivity', () => {
    it('binds the ON track to --toggle-track-on across light, dark, and high-contrast toggles', () => {
      const { container } = render(<SettingsToggle checked onChange={() => {}} label="מצב כהה" />);
      const { track } = partsOf(container);

      expectFill(track, TRACK_ON_TOKEN);

      document.documentElement.classList.add('dark');
      expectFill(track, TRACK_ON_TOKEN);

      document.documentElement.classList.add('high-contrast');
      expectFill(track, TRACK_ON_TOKEN);

      document.documentElement.classList.remove('dark', 'high-contrast');
      expectFill(track, TRACK_ON_TOKEN);
    });

    it('uses --toggle-track-on immediately when dark mode is already set before mount', () => {
      document.documentElement.classList.add('dark');
      const { container } = render(<SettingsToggle checked onChange={() => {}} label="מצב כהה" />);

      expectFill(partsOf(container).track, TRACK_ON_TOKEN);
    });
  });

  describe('GPU-composited RTL-aware knob travel', () => {
    it('anchors on logical insetInlineStart and translates via GPU transform classes', () => {
      const { container: off } = render(
        <SettingsToggle checked={false} onChange={() => {}} label="מצב כהה" />
      );
      const offKnob = partsOf(off).knob;
      expect(offKnob.style.insetInlineStart).toBe('4px');
      expect(offKnob.style.left).toBe('');
      expect(offKnob.className).toContain('transition-transform');
      expect(offKnob.className).toContain('motion-reduce:transition-none');
      expect(offKnob.className).toContain('translate-x-0');
      expect(offKnob.className).not.toContain('translate-x-[20px]');

      const { container: on } = render(
        <SettingsToggle checked onChange={() => {}} label="מצב כהה" />
      );
      const onKnob = partsOf(on).knob;
      expect(onKnob.style.insetInlineStart).toBe('4px');
      expect(onKnob.style.left).toBe('');
      expect(onKnob.className).toContain('transition-transform');
      expect(onKnob.className).toContain('motion-reduce:transition-none');
      expect(onKnob.className).toContain('translate-x-[20px]');
      expect(onKnob.className).toContain('rtl:-translate-x-[20px]');
    });
  });

  describe('tap target', () => {
    it('keeps the ≥44px target while the visual track stays 52x32', () => {
      const { container } = render(
        <SettingsToggle checked={false} onChange={() => {}} label="מצב כהה" />
      );

      const button = container.querySelector<HTMLElement>('button[role="switch"]');
      expect(button?.style.minWidth).toBe('44px');
      expect(button?.style.minHeight).toBe('44px');

      const visual = container.querySelector<HTMLElement>('span[aria-hidden="true"]');
      expect(visual?.style.width).toBe('52px');
      expect(visual?.style.height).toBe('32px');
    });
  });
});
