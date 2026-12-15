/**
 * Fresh Steel / Obsidian — ghost link button.
 */

interface GhostLinkProps {
  children: React.ReactNode;
  onClick?: () => void;
}

export function GhostLink({ children, onClick }: GhostLinkProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="focus-ring inline-flex items-center justify-center gap-1.5 rounded-xl transition-[color,background-color,transform] duration-150 hover:bg-[var(--fs-overlay-hover)] active:scale-[0.98] motion-reduce:active:scale-100"
      style={{
        fontFamily: 'var(--font-body)',
        fontSize: '14px',
        fontWeight: 600,
        color: 'var(--fs-muted)',
        minHeight: '44px',
        minWidth: '44px',
        background: 'none',
        border: 'none',
        cursor: 'pointer',
        padding: '8px 10px',
      }}
    >
      {children}
    </button>
  );
}
