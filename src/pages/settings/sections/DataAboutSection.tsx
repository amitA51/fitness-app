/**
 * Tiny app footer. The old static "data/version" card was removed; data
 * controls (export/sync/delete) now live under the "נתונים ופרטיות" group.
 *
 * The version is the package.json version Vite injects as `__APP_VERSION__`
 * (vite.config.ts). It used to be a hardcoded "v1.0.0" that could never report
 * a release. Vitest does not define the constant, hence the typeof guard.
 *
 * The credit line names the open-source work the app ships (full list and
 * licences in NOTICE.md): IronM's form-check rules and starting weights
 * (Apache-2.0), Google MediaPipe pose detection (Apache-2.0), and the
 * free-exercise-db demonstration images (public domain).
 */
const APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';

export function DataAboutSection() {
  return (
    <div className="text-center mt-2 mb-1" style={{ color: 'var(--fs-muted)' }}>
      <p
        dir="ltr"
        style={{
          margin: 0,
          fontFamily: 'var(--font-mono)',
          fontSize: '12px',
          letterSpacing: '-0.01em',
        }}
      >
        SPARKOS FITNESS{APP_VERSION ? ` · v${APP_VERSION}` : ''}
      </p>
      <p style={{ margin: '4px 0 0', fontFamily: 'var(--font-body)', fontSize: '12px' }}>
        בדיקת התנועה במצלמה מבוססת על IronM ועל MediaPipe של Google (קוד פתוח, Apache 2.0)
      </p>
    </div>
  );
}
