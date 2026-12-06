import { MotionConfig } from 'framer-motion';
import type { ReactNode } from 'react';
import { AppRouter } from './AppRouter';
import { AccessibilityWidget } from './components/a11y/AccessibilityWidget';
import { CookieConsentBanner } from './components/consent/CookieConsentBanner';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { EntitlementProvider } from './contexts/EntitlementContext';
import { LocaleProvider } from './contexts/LocaleContext';
import { SettingsProvider, useSettings } from './contexts/SettingsContext';
import { useLocalReminderSync } from './hooks/useLocalReminderSync';
import { useMotionConfigMode } from './hooks/useReducedMotion';
import { useA11yPrefs } from './services/a11yPrefs';

// ============================================================================
// App Component
// ============================================================================

/**
 * `reducedMotion="user"` only honours the OS preference. Both the in-app Settings
 * toggle and the IS 5568 Regulation 35 accessibility widget must switch Framer
 * Motion to `"always"` so every `m.*` component stops animating alongside CSS.
 */
function MotionPreferenceProvider({ children }: { children: ReactNode }) {
  const { settings } = useSettings();
  const a11yPrefs = useA11yPrefs();
  const domOrOsMode = useMotionConfigMode();
  const reducedMotion =
    settings.workoutSettings.reducedAnimations || a11yPrefs.reduceMotion || domOrOsMode === 'always'
      ? 'always'
      : 'user';

  return <MotionConfig reducedMotion={reducedMotion}>{children}</MotionConfig>;
}

/**
 * Mounts the Regulation 35 accessibility widget app-wide (Alt+A / custom event).
 * Shows the floating trigger on unauthenticated public screens (Login, Legal,
 * Accessibility Statement) while keeping the authenticated mobile nav unobstructed.
 */
function AppAccessibilityHost() {
  const { status } = useAuth();
  return <AccessibilityWidget showFloatingTrigger={status === 'unauthenticated'} />;
}

function App() {
  useLocalReminderSync();

  return (
    <LocaleProvider>
      <SettingsProvider>
        <MotionPreferenceProvider>
          <AuthProvider>
            <EntitlementProvider>
              <AppRouter />
              <AppAccessibilityHost />
              <CookieConsentBanner />
            </EntitlementProvider>
          </AuthProvider>
        </MotionPreferenceProvider>
      </SettingsProvider>
    </LocaleProvider>
  );
}

export default App;
