import { HelpCircle, Keyboard } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SettingsRow } from '../../../components/ui/SettingsRow';
import { SectionLabel } from '../../../components/ui/SettingsSectionLabel';
import { useGuidance } from '../../../contexts/GuidanceContext';

/**
 * Guidance section — the re-launch entry for the in-app first-use guidance
 * and the keyboard shortcuts hub trigger.
 */
export function GuidanceSection() {
  const { relaunchGuidance } = useGuidance();

  const openShortcuts = () => {
    window.dispatchEvent(new CustomEvent('sparkos:open-shortcuts'));
  };

  return (
    <div>
      <SectionLabel>הדרכה</SectionLabel>
      <SettingsCard>
        <SettingsRow
          icon={<HelpCircle size={15} aria-hidden="true" />}
          label="הצגת ההדרכה מחדש"
          divider={true}
        >
          <Button
            variant="secondary"
            shape="sharp"
            onClick={relaunchGuidance}
            aria-label="הצגת ההדרכה מחדש"
          >
            הצגה
          </Button>
        </SettingsRow>
        <SettingsRow
          icon={<Keyboard size={15} aria-hidden="true" />}
          label="קיצורי מקלדת"
          divider={false}
        >
          <Button
            variant="secondary"
            shape="sharp"
            onClick={openShortcuts}
            aria-label="פתיחת קיצורי מקלדת"
          >
            הצגה
          </Button>
        </SettingsRow>
      </SettingsCard>
    </div>
  );
}

export default GuidanceSection;
