// Fresh Steel / Obsidian design system — client-detail widget primitive (Stat)

export function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="px-4 py-3 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)]">
      <div className="font-body text-xs font-semibold text-[var(--fs-muted)]">{label}</div>
      <div
        className="mt-0.5 font-body text-xl font-bold tabular-nums"
        style={{ color: color ?? 'var(--fs-heading)' }}
      >
        {/* bdi auto-direction: Hebrew phrase values (e.g. 'פעיל', 'לפני 3 ימים')
            keep RTL while pure-numeric values still render LTR — never force ltr. */}
        <bdi>{value}</bdi>
      </div>
    </div>
  );
}
