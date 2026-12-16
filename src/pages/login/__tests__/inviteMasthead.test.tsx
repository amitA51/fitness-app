import { render, screen } from '@testing-library/react';
import { LazyMotion, domMax } from 'framer-motion';
import { beforeEach, describe, expect, it } from 'vitest';

import { rememberInviteContinuation } from '../../../services/authContinuation';
import { PENDING_AUTH_REDIRECT_KEY } from '../../../services/userScopedLocalData';
import { Masthead } from '../components/Masthead';

// T-162 finding 9: sign-in after an invite forgot the invite. The masthead sits
// above every login step (choice, sign in, sign up), so it is where the invite
// is remembered on screen.

const renderMasthead = () =>
  render(
    <LazyMotion features={domMax}>
      <Masthead />
    </LazyMotion>
  );

beforeEach(() => {
  localStorage.clear();
});

describe('login masthead', () => {
  it('talks about the waiting invite, and shows its code, when opened from one', () => {
    rememberInviteContinuation('ab12cd');
    renderMasthead();

    expect(screen.getByText(/קוד ההזמנה/, { selector: 'p.leading-snug' })).toHaveTextContent(
      'קוד ההזמנה מהמאמן מחכה לכם.'
    );
    expect(screen.getByText(/תחוברו למאמן אוטומטית/)).toBeInTheDocument();
    expect(screen.getByText('AB12CD')).toHaveAttribute('dir', 'ltr');
    expect(screen.queryByText(/כתבו סטים/)).not.toBeInTheDocument();
  });

  it('keeps the generic pitch with no invite', () => {
    renderMasthead();

    expect(screen.getByText(/כתבו סטים/)).toBeInTheDocument();
    expect(screen.queryByText(/קוד ההזמנה/)).not.toBeInTheDocument();
  });

  it('ignores a stray code whose continuation does not match', () => {
    rememberInviteContinuation('ab12cd');
    localStorage.setItem(PENDING_AUTH_REDIRECT_KEY, '/somewhere-else');
    renderMasthead();

    expect(screen.getByText(/כתבו סטים/)).toBeInTheDocument();
  });

  it('renders the unified SparkOS icon mark instead of the legacy FS monogram', () => {
    const { container } = renderMasthead();

    expect(screen.queryByText('FS')).not.toBeInTheDocument();
    expect(container.querySelector('.login-masthead-mark svg')).not.toBeNull();
  });
});
