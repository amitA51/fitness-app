// @vitest-environment node
// android.includePlugins (capacitor.config.ts) is an ALLOWLIST: a Capacitor
// plugin missing from it silently disappears from the APK. It exists to keep
// @capacitor/push-notifications (which pulls firebase-messaging on Android) out.
// This pins the list to every Capacitor plugin in package.json, minus push.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import config from '../../../../capacitor.config';

const root = join(__dirname, '..', '..', '..', '..');
const readJson = (path: string): Record<string, unknown> =>
  JSON.parse(readFileSync(join(root, path), 'utf8')) as Record<string, unknown>;

const ANDROID_EXCLUDED = ['@capacitor/push-notifications'];

const capacitorPluginsWithAndroid = (): string[] => {
  const deps = Object.keys((readJson('package.json').dependencies ?? {}) as Record<string, string>);
  return deps
    .filter((name) => {
      const pkg = readJson(join('node_modules', name, 'package.json'));
      const capacitor = pkg.capacitor as { android?: unknown } | undefined;
      return Boolean(capacitor?.android);
    })
    .sort();
};

describe('capacitor.config android.includePlugins', () => {
  const included = [...(config.android.includePlugins ?? [])].sort();

  it('keeps @capacitor/push-notifications (and with it Firebase) out of Android', () => {
    expect(included).not.toContain('@capacitor/push-notifications');
  });

  it('lists every other Capacitor plugin in package.json, so none silently drops from the APK', () => {
    const expected = capacitorPluginsWithAndroid().filter((n) => !ANDROID_EXCLUDED.includes(n));
    expect(included).toEqual(expected);
  });

  it('push-notifications is still a dependency (used on iOS)', () => {
    expect(capacitorPluginsWithAndroid()).toContain('@capacitor/push-notifications');
  });
});
