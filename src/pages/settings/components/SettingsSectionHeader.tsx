import { useMemo } from 'react';
import { SectionLabel } from '../../../components/ui/SettingsSectionLabel';
import { SavedIndicator } from './SavedIndicator';

/**
 * Shared section heading with a memoized autosave indicator in the trailing
 * slot, avoiding inline JSX props at every autosaving section call site.
 */
export function SettingsSectionHeader({
  title,
  saved,
}: {
  title: string;
  saved: boolean;
}) {
  const trailing = useMemo(() => <SavedIndicator saved={saved} />, [saved]);
  return <SectionLabel trailing={trailing}>{title}</SectionLabel>;
}

export default SettingsSectionHeader;
