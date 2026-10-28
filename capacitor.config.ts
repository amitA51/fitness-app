// ============================================================================
// Capacitor configuration.
//
// The native iOS/Android projects (ios/, android/) are added on macOS / CI —
// see docs/native-capacitor-setup.md. The web PWA build (vite) is unaffected:
// nothing in src/ imports @capacitor/*; platform detection is runtime-only via
// src/utils/platform.ts. This file is intentionally untyped (no @capacitor/cli
// import) so the web project does not need the Capacitor packages installed.
// ============================================================================

const config = {
  appId: 'com.sparkos.fitness',
  appName: 'SparkOS Fitness',
  webDir: 'dist',
  ios: {
    contentInset: 'always',
  },
  android: {
    // @capacitor-community/background-geolocation (live run tracking): the
    // modern WebMessage bridge stops delivering location callbacks after ~5
    // minutes with the screen off, which would freeze a run's distance. The
    // plugin's documented fix is the legacy bridge.
    useLegacyBridge: true,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
    },
    LocalNotifications: {
      // android/app/src/main/res/drawable/ic_stat_notify.xml - referenced by
      // resource NAME, without extension or @drawable/ prefix.
      smallIcon: 'ic_stat_notify',
      // --fs-accent from src/styles/tokens.css (light theme). Android tints the
      // small icon's alpha mask with this, so it must be a literal hex here -
      // the native layer cannot read a CSS custom property.
      iconColor: '#43c7a5',
    },
    // @capacitor/keyboard. iOS does not resize the WebView for the keyboard on
    // its own, so a composer pinned to the bottom (fixed bottom-0: messages,
    // group chat, coach broadcast) ended up behind it. 'native' shrinks the
    // WebView to the space above the keyboard, so every bottom-pinned field
    // sits right on top of it with no per-page code. Android needs nothing
    // here: Capacitor 8's SystemBars pads the WebView by the keyboard height,
    // and the activity is adjustResize (AndroidManifest.xml).
    // autoBackdropColor 'dom': the strip behind the keyboard takes the page's
    // background, so the dark theme does not flash white while it slides in.
    Keyboard: {
      resize: 'native',
      autoBackdropColor: 'dom',
    },
    // Added during native integration: Haptics, Browser, PushNotifications,
    // Preferences, App, StatusBar, @revenuecat/purchases-capacitor.
  },
};

export default config;
