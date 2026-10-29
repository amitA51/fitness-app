import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Inside the Android / iOS shells `window.location.origin` is https://localhost
// (or capacitor://localhost). Batch 47 found three links built from it that a
// phone could not open: the password-reset email, the shared coach invite and
// the invited trainee's confirmation email. This gate keeps a fourth from
// shipping: every line that reads the page origin must either pick the public
// site on native (mention PUBLIC_SITE_ORIGIN on the same line) or say, with an
// `origin-ok:` comment on that line, why the page origin is right there.

const ROOT = join(__dirname, '..');

function findBareOriginUses(source: string): number[] {
  const hits: number[] = [];
  source.split('\n').forEach((line, i) => {
    const code = line.trim();
    if (code.startsWith('*') || code.startsWith('//') || code.startsWith('/*')) return;
    if (!/location\.origin/.test(code)) return;
    if (/PUBLIC_SITE_ORIGIN/.test(code) || /origin-ok:/.test(code)) return;
    hits.push(i + 1);
  });
  return hits;
}

function walk(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir).sort()) {
    if (name === 'test' || name === '__tests__' || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) acc.push(p);
  }
  return acc;
}

describe('links built from the page origin', () => {
  it('flags a bare origin link and passes the guarded forms', () => {
    const fixture = [
      'const a = `${window.location.origin}/join?code=${code}`;',
      'const b = native ? PUBLIC_SITE_ORIGIN : window.location.origin;',
      ' * Inside the apps window.location.origin is https://localhost',
      'if (url.origin !== window.location.origin) return null; // origin-ok: same-origin check',
      '// window.location.origin in a line comment',
    ].join('\n');
    expect(findBareOriginUses(fixture)).toEqual([1]);
  });

  it('src has no bare origin link', () => {
    const offenders: string[] = [];
    for (const f of walk(ROOT)) {
      for (const line of findBareOriginUses(readFileSync(f, 'utf8'))) {
        offenders.push(`${relative(ROOT, f)}:${line}`);
      }
    }
    expect(offenders, `Link built from the page origin:\n${offenders.join('\n')}`).toEqual([]);
  });
});
