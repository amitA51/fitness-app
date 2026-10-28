/**
 * Tiny app footer. The old static "data/version" card was removed; data
 * controls (export/sync/delete) now live under the "נתונים ופרטיות" group.
 *
 * The version is the package.json version Vite injects as `__APP_VERSION__`
 * (vite.config.ts). It used to be a hardcoded "v1.0.0" that could never report
 * a release. Vitest does not define the constant, hence the typeof guard.
 */
const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';

export function DataAboutSection() {
  return (
    <p
      className="text-center mt-2 mb-1"
      style={{
        fontFamily: 'var(--font-mono)',
        fontSize: '11px',
        letterSpacing: '-0.01em',
        color: 'var(--fs-muted)',
      }}
    >
      SPARKOS FITNESS{APP_VERSION ? ` · v${APP_VERSION}` : ''}
    </p>
  );
}
