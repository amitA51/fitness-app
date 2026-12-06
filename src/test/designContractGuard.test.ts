import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Static design-contract regression guardrails for SparkOS Fitness.
 *
 * Prevents re-introducing four high-impact defects caught in the full audit:
 *  1. Undefined CSS variables (`--bg-card`, `--fs-bg-dark`, `--radius-sheet`,
 *     `--shadow-accent`, `--shadow-sm`) that silently degrade modals, charts,
 *     and elevation shadows.
 *  2. Cross-project email leaks (`pgishonim@gmail.com`).
 *  3. Bare `min-h-screen` without a dynamic-viewport `100dvh` pairing (breaks
 *     mobile Safari/Android dynamic toolbars).
 *  4. `transition-all` in TSX (animates layout properties and hurts 60-120fps
 *     compositor budgets).
 */

const ROOT = join(__dirname, '..');

const UNDEFINED_CSS_VAR_RE =
  /(?:^|[^-\w])(--(?:bg-card|fs-bg-dark|radius-sheet|shadow-accent|shadow-sm))(?![-\w])/;
const LEAKED_EMAIL_RE = /pgishonim@gmail\.com/i;
const MIN_H_SCREEN_RE = /\bmin-h-screen\b/;
const DVH_PAIR_RE = /\b(?:min-h-\[100dvh\]|min-h-dvh)\b|100dvh/;
const TRANSITION_ALL_RE = /\btransition-all\b/;

function walk(dir: string, exts: RegExp, acc: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    if (name === 'test' || name === '__tests__' || name.startsWith('.')) continue;
    const fullPath = join(dir, name);
    if (statSync(fullPath).isDirectory()) {
      walk(fullPath, exts, acc);
    } else if (exts.test(name) && !/\.test\.tsx?$/.test(name)) {
      acc.push(fullPath);
    }
  }
  return acc;
}

function isCommentLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*');
}

function stripInlineComment(line: string): string {
  // Strip trailing // comments outside of URLs (https://, http://)
  return line.replace(/(?<!:)\/\/.*$/, '');
}

function findUndefinedCssVars(source: string): number[] {
  const hits: number[] = [];
  source.split('\n').forEach((line, index) => {
    if (isCommentLine(line)) return;
    const code = stripInlineComment(line);
    if (UNDEFINED_CSS_VAR_RE.test(code)) {
      hits.push(index + 1);
    }
  });
  return hits;
}

function findLeakedEmails(source: string): number[] {
  const hits: number[] = [];
  source.split('\n').forEach((line, index) => {
    if (LEAKED_EMAIL_RE.test(line)) {
      hits.push(index + 1);
    }
  });
  return hits;
}

function findUnpairedMinHScreen(source: string): number[] {
  const lines = source.split('\n');
  const hits: number[] = [];
  lines.forEach((line, index) => {
    if (isCommentLine(line)) return;
    const code = stripInlineComment(line);
    if (!MIN_H_SCREEN_RE.test(code)) return;
    if (DVH_PAIR_RE.test(code)) return;
    // Allow pairing within the same multi-line JSX opening tag (stop at `>`).
    let paired = false;
    if (!code.includes('>')) {
      for (let j = index + 1; j < Math.min(lines.length, index + 6); j++) {
        const nextLine = stripInlineComment(lines[j] ?? '');
        if (DVH_PAIR_RE.test(nextLine)) {
          paired = true;
          break;
        }
        if (nextLine.includes('>')) break;
      }
    }
    if (!paired) {
      hits.push(index + 1);
    }
  });
  return hits;
}

function findTransitionAll(source: string): number[] {
  const hits: number[] = [];
  source.split('\n').forEach((line, index) => {
    if (isCommentLine(line)) return;
    const code = stripInlineComment(line);
    if (TRANSITION_ALL_RE.test(code)) {
      hits.push(index + 1);
    }
  });
  return hits;
}

describe('designContractGuard — helper fixtures', () => {
  it('flags undefined CSS variables and ignores valid Fresh Steel tokens and comments', () => {
    const fixture = [
      'const a = "bg-[var(--bg-card)]";',
      "const b = readToken('--fs-bg-dark', '#111111');",
      'const c = "var(--radius-sheet)";',
      'const d = "var(--shadow-accent)";',
      'const e = "var(--shadow-sm)";',
      'const ok = "var(--fs-surface) var(--fs-panel) var(--radius-2xl) var(--shadow-card)";',
      '// old --bg-card comment should not trigger',
    ].join('\n');
    expect(findUndefinedCssVars(fixture)).toEqual([1, 2, 3, 4, 5]);
  });

  it('flags pgishonim@gmail.com leaks case-insensitively', () => {
    const fixture = [
      'const ok = "support@sparkos.app";',
      'const bad = "mailto:pgishonim@gmail.com";',
    ].join('\n');
    expect(findLeakedEmails(fixture)).toEqual([2]);
  });

  it('flags bare min-h-screen while allowing 100dvh pairings', () => {
    const fixture = [
      '<div className="min-h-screen flex">',
      '<div className="min-h-screen min-h-[100dvh] flex">',
      '<div className="min-h-screen" style={{ minHeight: "100dvh" }}>',
      '<div className="min-h-screen min-h-dvh">',
      '<div',
      '  className="min-h-screen flex"',
      '  style={{ minHeight: "100dvh" }}',
      '>',
    ].join('\n');
    expect(findUnpairedMinHScreen(fixture)).toEqual([1]);
  });

  it('flags transition-all in TSX while allowing scoped transitions', () => {
    const fixture = [
      '<button className="transition-colors duration-150" />',
      '<button className="transition-all duration-200" />',
      '// avoid transition-all in comments',
    ].join('\n');
    expect(findTransitionAll(fixture)).toEqual([2]);
  });
});

describe('designContractGuard — repository checks', () => {
  it('src/**/*.{ts,tsx,css} contains zero undefined legacy CSS variables', () => {
    const offenders: string[] = [];
    for (const file of walk(ROOT, /\.(ts|tsx|css)$/)) {
      const lines = findUndefinedCssVars(readFileSync(file, 'utf8'));
      for (const line of lines) {
        offenders.push(`${relative(ROOT, file)}:${line}`);
      }
    }
    expect(offenders, `Undefined CSS variables found at:\n${offenders.join('\n')}`).toEqual([]);
  });

  it('src/ contains zero pgishonim@gmail.com leaks', () => {
    const offenders: string[] = [];
    for (const file of walk(ROOT, /\.(ts|tsx|css|json)$/)) {
      const lines = findLeakedEmails(readFileSync(file, 'utf8'));
      for (const line of lines) {
        offenders.push(`${relative(ROOT, file)}:${line}`);
      }
    }
    expect(offenders, `Leaked pgishonim@gmail.com found at:\n${offenders.join('\n')}`).toEqual([]);
  });

  it('src/**/*.{ts,tsx} has zero min-h-screen without 100dvh', () => {
    const offenders: string[] = [];
    for (const file of walk(ROOT, /\.(ts|tsx)$/)) {
      const lines = findUnpairedMinHScreen(readFileSync(file, 'utf8'));
      for (const line of lines) {
        offenders.push(`${relative(ROOT, file)}:${line}`);
      }
    }
    expect(
      offenders,
      `Bare min-h-screen without 100dvh found at:\n${offenders.join('\n')}`
    ).toEqual([]);
  });

  it('src/**/*.tsx contains zero transition-all utilities', () => {
    const offenders: string[] = [];
    for (const file of walk(ROOT, /\.tsx$/)) {
      const lines = findTransitionAll(readFileSync(file, 'utf8'));
      for (const line of lines) {
        offenders.push(`${relative(ROOT, file)}:${line}`);
      }
    }
    expect(offenders, `transition-all found in TSX at:\n${offenders.join('\n')}`).toEqual([]);
  });
});
