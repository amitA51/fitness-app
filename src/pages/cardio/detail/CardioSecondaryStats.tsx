import { Flame, Heart, Layers, type LucideIcon, Mountain, Zap } from 'lucide-react';
import { UNIT_M } from '../../../utils/cardio/format';
import type { CardioSummary } from './detailModel';

const ZONE_NAMES = ['', 'התאוששות', 'קל', 'בינוני', 'מאומץ', 'מקסימלי'] as const;

const EFFORT_NAMES: Record<number, string> = {
  2: 'קל מאוד',
  4: 'קל',
  6: 'בינוני',
  8: 'קשה',
  10: 'מקסימלי',
};

function effortName(rpe: number): string {
  return EFFORT_NAMES[rpe] ?? `${rpe} מתוך 10`;
}

interface StatCardTileProps {
  Icon: LucideIcon;
  label: string;
  value: string;
  unit?: string;
  note?: string;
  isNumeric?: boolean;
}

function StatCardTile({ Icon, label, value, unit, note, isNumeric = true }: StatCardTileProps) {
  return (
    <div className="cardio-stat cardio-stat--elevated">
      <span className="cardio-stat-label inline-flex items-center gap-1.5">
        <span style={{ color: 'var(--fs-accent-2)' }} aria-hidden="true">
          <Icon size={14} />
        </span>
        {label}
      </span>
      <span className="inline-flex items-baseline gap-1 flex-wrap">
        {isNumeric ? (
          <span dir="ltr" className="cardio-stat-value kinetic-number tabular-nums">
            {value}
          </span>
        ) : (
          <span className="cardio-stat-value">{value}</span>
        )}
        {unit && <span className="cardio-stat-unit">{unit}</span>}
      </span>
      {note && <span className="cardio-stat-unit">{note}</span>}
    </div>
  );
}

interface CardioSecondaryStatsProps {
  summary: CardioSummary;
  zone: number | null;
  sets: number;
}

export function CardioSecondaryStats({ summary, zone, sets }: CardioSecondaryStatsProps) {
  const { calories, avgHr, maxHr, elevationGainM, effort } = summary;
  const tiles = [
    avgHr !== null && (
      <StatCardTile
        key="avg-hr"
        Icon={Heart}
        label="דופק ממוצע"
        value={String(avgHr)}
        unit="bpm"
        note={zone ? `אזור ${zone} · ${ZONE_NAMES[zone]}` : undefined}
      />
    ),
    maxHr !== null && (
      <StatCardTile key="max-hr" Icon={Heart} label="דופק מרבי" value={String(maxHr)} unit="bpm" />
    ),
    calories !== null && calories > 0 && (
      <StatCardTile
        key="kcal"
        Icon={Flame}
        label="קלוריות"
        value={String(calories)}
        unit="קק״ל"
        note={summary.caloriesFromWatch ? 'מהשעון' : 'הערכה'}
      />
    ),
    elevationGainM > 0 && (
      <StatCardTile
        key="climb"
        Icon={Mountain}
        label="עלייה מצטברת"
        value={String(Math.round(elevationGainM))}
        unit={UNIT_M}
      />
    ),
    effort !== null && (
      <StatCardTile
        key="effort"
        Icon={Zap}
        label="מאמץ"
        value={effortName(effort)}
        isNumeric={false}
      />
    ),
    sets > 1 && <StatCardTile key="sets" Icon={Layers} label="מקטעים" value={String(sets)} />,
  ].filter(Boolean);

  if (tiles.length === 0) return null;
  return (
    <section aria-label="נתוני מאמץ נוספים" className="cardio-stats">
      {tiles}
    </section>
  );
}
