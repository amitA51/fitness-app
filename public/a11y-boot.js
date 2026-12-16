// Synchronous pre-paint theme & IS 5568 Reg 35 accessibility bootstrap.
// Served as a same-origin external script (/a11y-boot.js) to stay compliant
// with CSP `script-src 'self'` while eliminating dark/HC/a11y FOUC.
(() => {
  const docEl = document.documentElement;
  if (!docEl?.classList) return;
  const cl = docEl.classList;

  let hasStoredAppSettings = false;
  try {
    const rawApp = localStorage.getItem('appSettings');
    if (rawApp) {
      const app = JSON.parse(rawApp);
      if (app && typeof app === 'object') {
        hasStoredAppSettings = true;
        if (app.darkMode === true) cl.add('dark');
        const ws = app.workoutSettings;
        if (ws && typeof ws === 'object') {
          if (ws.highContrast === true) cl.add('high-contrast');
          if (ws.largeText === true) cl.add('large-text');
          if (ws.reducedAnimations === true) cl.add('reduce-motion');
        }
      }
    }
  } catch {
    // Ignore unavailable storage or malformed JSON.
  }

  if (!hasStoredAppSettings) {
    try {
      if (window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
        cl.add('dark');
      }
    } catch {
      // Ignore matchMedia errors in restricted environments.
    }
  }

  try {
    const rawPrefs = localStorage.getItem('sparkos_a11y_prefs_v1');
    if (!rawPrefs) return;
    const p = JSON.parse(rawPrefs);
    if (!p || typeof p !== 'object') return;

    if (p.links === true) cl.add('a11y-links');
    if (p.headings === true) cl.add('a11y-headings');

    if (p.contrast === 'high') {
      cl.add('a11y-contrast-high');
      cl.add('high-contrast');
    } else if (p.contrast === 'invert') {
      cl.remove('high-contrast');
      cl.add('a11y-contrast-invert');
    } else if (p.contrast === 'mono') {
      cl.remove('high-contrast');
      cl.add('a11y-contrast-mono');
    }

    if (p.textSize === 115) {
      cl.add('a11y-text-115');
    } else if (p.textSize === 130) {
      cl.add('a11y-text-130');
    } else if (p.textSize === 150) {
      cl.add('a11y-text-150');
    }

    if (p.lineSpacing === '1.6') {
      cl.add('a11y-lines-16');
    } else if (p.lineSpacing === '2.0') {
      cl.add('a11y-lines-20');
    }

    if (p.readableFont === true) cl.add('a11y-readable-font');

    if (p.reduceMotion === true) {
      cl.add('a11y-reduce-motion');
      cl.add('reduce-motion');
    }
  } catch {
    // Ignore unavailable storage or malformed JSON.
  }
})();

// Non-blocking Google Fonts activation: flips #sparkos-fonts from media="print"
// to "all" once loaded without inline onload handlers (stays CSP script-src 'self').
(() => {
  let hooked = false;
  const activateFonts = () => {
    const fontLink = document.getElementById('sparkos-fonts');
    if (!fontLink || fontLink.media === 'all') return;
    if (fontLink.sheet) {
      fontLink.media = 'all';
      return;
    }
    if (hooked) return;
    hooked = true;
    fontLink.addEventListener(
      'load',
      () => {
        fontLink.media = 'all';
      },
      { once: true }
    );
  };
  activateFonts();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', activateFonts, { once: true });
  }
})();
