import { memo } from 'react';

interface DesktopSetTableHeaderProps {
  showLoadColumn: boolean;
}

const HEADER_CELL_STYLE = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  fontWeight: 700,
  color: 'var(--fs-muted)',
} as const;

export const DesktopSetTableHeader = memo(function DesktopSetTableHeader({
  showLoadColumn,
}: DesktopSetTableHeaderProps) {
  return (
    <thead>
      <tr
        style={{
          borderBottom: '1px solid var(--color-separator)',
          background: 'var(--fs-surface-2)',
        }}
      >
        <th
          scope="col"
          className="py-2.5 ps-4 pe-2 text-start"
          style={{ ...HEADER_CELL_STYLE, width: 88 }}
        >
          סט
        </th>
        <th
          scope="col"
          className="py-2.5 px-2 text-start"
          style={{ ...HEADER_CELL_STYLE, width: 144 }}
        >
          אימון קודם
        </th>
        {showLoadColumn && (
          <th scope="col" className="py-2.5 px-2 text-center" style={HEADER_CELL_STYLE}>
            משקל (ק״ג)
          </th>
        )}
        <th scope="col" className="py-2.5 px-2 text-center" style={HEADER_CELL_STYLE}>
          חזרות
        </th>
        <th
          scope="col"
          className="py-2.5 px-2 text-center text-xs font-bold w-24"
          style={{ fontFamily: 'var(--font-mono)', color: 'var(--fs-muted)' }}
        >
          RPE
        </th>
        <th
          scope="col"
          className="py-2.5 ps-2 pe-4 text-end align-middle"
          style={{ ...HEADER_CELL_STYLE, width: 156 }}
        >
          סטטוס
        </th>
      </tr>
    </thead>
  );
});
