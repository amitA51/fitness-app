/**
 * Fresh Steel / Obsidian — ghost link button.
 */

import '../login.css';

interface GhostLinkProps {
  children: React.ReactNode;
  onClick?: () => void;
}

export function GhostLink({ children, onClick }: GhostLinkProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="login-ghost-link focus-ring inline-flex items-center justify-center gap-1.5 rounded-xl transition-[color,background-color,transform] duration-150 hover:bg-[var(--fs-overlay-hover)] active:scale-[0.98] motion-reduce:active:scale-100"
    >
      {children}
    </button>
  );
}
