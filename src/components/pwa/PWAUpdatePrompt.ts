// Compatibility module for src/main.tsx and tests importing from './components/pwa/PWAUpdatePrompt'.
// Keeping this pure .ts entry re-exporting separate component and helper modules
// preserves every caller contract while eliminating Fast Refresh warnings.
export { PWAUpdatePrompt } from './PWAUpdatePromptBanner';
export {
  FLUSH_WORKOUT_DRAFT_EVENT,
  WORKOUT_LIFECYCLE_EVENT,
  flushWorkoutDraft,
  isActiveSessionInProgress,
} from './pwaSessionGuard';
