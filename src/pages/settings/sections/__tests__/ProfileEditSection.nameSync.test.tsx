// ============================================================================
// ProfileEditSection follows the one name: the public name is shown read-only
// (it is edited in "פרטים אישיים", which pushes it through useSettingsState),
// a pushed name appears while the editor is open, and "שמירת פרופיל" never
// sends a name, so it cannot write an old one back.
// ============================================================================

import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DISPLAY_NAME_UPDATED_EVENT } from '../../../../services/profile/displayNameSync';
import type { ProfilePatch, ProfilePublic } from '../../../../services/profile/types';
import { ProfileEditSection } from '../ProfileEditSection';

const updateProfile = vi.hoisted(() =>
  vi.fn((_patch: ProfilePatch) => Promise.resolve({ error: null as string | null }))
);

vi.mock('../../../../services/profile/profileService', () => ({
  getMyProfile: (): Promise<ProfilePublic> =>
    Promise.resolve({ id: 'u1', displayName: 'דנה', bio: null, avatarUrl: null, isPublic: false }),
  updateProfile: (patch: ProfilePatch) => updateProfile(patch),
  uploadAvatar: vi.fn(async () => ({ url: null, error: 'not used' })),
}));

describe('ProfileEditSection · one name', () => {
  it('shows the public name read-only and follows a pushed name', async () => {
    render(<ProfileEditSection />);
    expect(await screen.findByText('דנה')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'שם תצוגה' })).not.toBeInTheDocument();

    act(() => {
      window.dispatchEvent(new CustomEvent(DISPLAY_NAME_UPDATED_EVENT, { detail: 'דנה כהן' }));
    });
    expect(screen.getByText('דנה כהן')).toBeInTheDocument();
  });

  it('saving the profile never sends a name', async () => {
    render(<ProfileEditSection />);
    await screen.findByText('דנה');
    fireEvent.click(screen.getByRole('button', { name: 'שמירת פרופיל' }));
    await waitFor(() => expect(updateProfile).toHaveBeenCalled());
    const calls = updateProfile.mock.calls;
    const patch = calls[calls.length - 1]?.[0];
    expect(patch).not.toHaveProperty('displayName');
  });
});
