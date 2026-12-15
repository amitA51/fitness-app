import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const STYLES_DIR = join(__dirname, '../../../styles');
const TOKENS = readFileSync(join(STYLES_DIR, 'tokens.css'), 'utf8');
const MOTION = readFileSync(join(STYLES_DIR, 'motion.css'), 'utf8');
const TYPOGRAPHY = readFileSync(join(STYLES_DIR, 'typography.css'), 'utf8');
const COMPONENTS = readFileSync(join(STYLES_DIR, 'components.css'), 'utf8');
const LIQUID_GLASS = readFileSync(join(STYLES_DIR, 'liquid-glass.css'), 'utf8');
const ATMOSPHERIC = readFileSync(join(STYLES_DIR, 'atmospheric.css'), 'utf8');
const GLOBAL = readFileSync(join(STYLES_DIR, 'global.css'), 'utf8');

function extractSelectorBodies(css: string, selector: string): string {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const bodies: string[] = [];
  let depth = 0;
  let headerStart = 0;
  let blockStart = -1;
  let matches = false;

  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];
    if (ch === '{') {
      if (depth === 0) {
        const header = stripped.slice(headerStart, i).trim();
        if (!header.startsWith('@')) {
          const parts = header
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          matches = parts.includes(selector);
        } else {
          matches = false;
        }
        blockStart = i + 1;
      }
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        if (matches && blockStart !== -1) {
          bodies.push(stripped.slice(blockStart, i));
        }
        blockStart = -1;
        matches = false;
        headerStart = i + 1;
      }
    } else if (ch === ';' && depth === 0) {
      headerStart = i + 1;
    }
  }
  return bodies.join('\n');
}

function getToken(block: string, name: string): string | null {
  const match = new RegExp(`(?:^|[\\s;])${name}:\\s*([^;]+);`).exec(block);
  return match?.[1]?.trim() ?? null;
}

function parseHex(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) throw new Error(`Expected 6-digit hex, got: ${hex}`);
  const n = Number.parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(hexA: string, hexB: string): number {
  const l1 = luminance(parseHex(hexA));
  const l2 = luminance(parseHex(hexB));
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe('Design system tokens & materiality contract', () => {
  it('defines the Obsidian dark 4-step elevation ladder and machined specular edge', () => {
    const dark = extractSelectorBodies(TOKENS, 'html.dark');
    expect(getToken(dark, '--fs-bg')?.toLowerCase()).toBe('#000000');
    expect(getToken(dark, '--fs-surface')?.toLowerCase()).toBe('#101213');
    expect(getToken(dark, '--fs-surface-inset')?.toLowerCase()).toBe('#191c1e');
    expect(getToken(dark, '--fs-surface-2')?.toLowerCase()).toBe('#232729');
    expect(getToken(dark, '--edge-highlight')).toBe('inset 0 0.5px 0 rgba(255, 255, 255, 0.08)');
  });

  it('clears WCAG AA text contrast across all 4 theme states (light, dark, light+HC, dark+HC)', () => {
    const light = extractSelectorBodies(TOKENS, ':root');
    const dark = extractSelectorBodies(TOKENS, 'html.dark');
    const hc = extractSelectorBodies(TOKENS, 'html.high-contrast');

    for (const surface of [
      getToken(light, '--fs-bg'),
      getToken(light, '--fs-surface'),
      getToken(light, '--fs-surface-inset'),
      getToken(light, '--fs-surface-2'),
    ]) {
      expect(contrast(getToken(light, '--fs-ink')!, surface!)).toBeGreaterThanOrEqual(7);
      expect(contrast(getToken(light, '--fs-muted')!, surface!)).toBeGreaterThanOrEqual(4.5);
    }

    for (const surface of [
      getToken(dark, '--fs-bg'),
      getToken(dark, '--fs-surface'),
      getToken(dark, '--fs-surface-inset'),
      getToken(dark, '--fs-surface-2'),
    ]) {
      expect(contrast(getToken(dark, '--fs-ink')!, surface!)).toBeGreaterThanOrEqual(12);
      expect(contrast(getToken(dark, '--fs-muted')!, surface!)).toBeGreaterThanOrEqual(4.5);
    }

    // Both light+HC and dark+HC resolve inside the HC block (pinned literals)
    for (const surface of [
      getToken(hc, '--fs-bg'),
      getToken(hc, '--fs-surface'),
      getToken(hc, '--fs-surface-inset'),
      getToken(hc, '--fs-surface-2'),
    ]) {
      expect(contrast(getToken(hc, '--fs-ink')!, surface!)).toBeGreaterThanOrEqual(18);
      expect(contrast(getToken(hc, '--fs-muted')!, surface!)).toBeGreaterThanOrEqual(15);
    }
  });

  it('uses Fresh Steel hue-tinted shadows on light mode instead of pure black', () => {
    const light = extractSelectorBodies(TOKENS, ':root');
    for (const shadowToken of [
      '--elevation-1',
      '--elevation-2',
      '--elevation-3',
      '--shadow-button',
      '--shadow-button-hover',
      '--shadow-lift',
      '--shadow-deep',
      '--shadow-glass',
    ]) {
      const val = getToken(light, shadowToken);
      expect(val, `${shadowToken} missing in :root`).toBeTruthy();
      expect(val).not.toContain('rgba(0, 0, 0');
    }
  });

  it('provides prefers-reduced-transparency fallbacks for translucent chrome', () => {
    expect(TOKENS).toMatch(/@media\s*\(prefers-reduced-transparency:\s*reduce\)/);
    expect(LIQUID_GLASS).toMatch(/@media\s*\(prefers-reduced-transparency:\s*reduce\)/);
    expect(LIQUID_GLASS).toContain('.glass-nav');
    expect(LIQUID_GLASS).toContain('.liquid-glass-pill');
    expect(LIQUID_GLASS).toContain('.liquid-glass-rail');
  });

  it('provides logical RTL scroll-fade utilities and distinct Obsidian active pill contrast', () => {
    expect(GLOBAL).toContain('.scroll-fade-end');
    expect(GLOBAL).toContain('.scroll-fade-end:dir(rtl)');
    expect(GLOBAL).toContain('html.high-contrast .scroll-fade-end');
    expect(LIQUID_GLASS).toContain('html.dark .liquid-glass-active-pill');
    expect(LIQUID_GLASS).toContain('var(--fs-steel)');
  });
});

describe('Motion & typography engineering guardrails', () => {
  it('declares Emil strong ease-out and iOS drawer curves in tokens.css', () => {
    const root = extractSelectorBodies(TOKENS, ':root');
    expect(getToken(root, '--ease-out')).toBe('cubic-bezier(0.23, 1, 0.32, 1)');
    expect(getToken(root, '--ease-drawer')).toBe('cubic-bezier(0.32, 0.72, 0, 1)');
  });

  it('contains zero transition: all declarations across src/styles/*.css', () => {
    const allCss = [TOKENS, MOTION, TYPOGRAPHY, COMPONENTS, LIQUID_GLASS, ATMOSPHERIC, GLOBAL];
    for (const css of allCss) {
      const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
      expect(stripped).not.toMatch(/transition\s*:\s*all\b/i);
    }
  });

  it('contains zero scale(0) entrance keyframes in motion.css', () => {
    const stripped = MOTION.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(stripped).not.toMatch(/scale\(\s*0\s*\)/);
  });

  it('enforces Hebrew typography readability, balanced headings, pretty prose, and kinetic hero figures', () => {
    expect(TYPOGRAPHY).toContain('text-wrap: balance;');
    expect(TYPOGRAPHY).toContain('text-wrap: pretty;');
    expect(TYPOGRAPHY).toContain('letter-spacing: normal;');
    expect(TYPOGRAPHY).toContain('font-variant-numeric: tabular-nums lining-nums;');
    expect(TYPOGRAPHY).toContain('letter-spacing: -0.03em;');
  });
});
