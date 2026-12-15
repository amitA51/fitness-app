// FormLabHero — atmospheric deep-teal readiness header & RTL segmented tab bar.
import { Activity, Camera, History, ShieldCheck } from 'lucide-react';
import { type KeyboardEvent, memo, useCallback, useRef } from 'react';
import { SUPPORTED_EXERCISE_COUNT } from '../../../services/formCheck/moves';
import { LAB_TABS, type LabTab, arrowTabIndex } from './formLabCatalog';
import '../formCheck.css';

interface FormLabHeroProps {
  activeTab: LabTab;
  averageScore: number | null;
  historyCount: number;
  isRTL: boolean;
  onSelectTab: (tab: LabTab) => void;
}

export const FormLabHero = memo<FormLabHeroProps>(
  ({ activeTab, averageScore, historyCount, isRTL, onSelectTab }) => {
    const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

    const handleTabKeyDown = useCallback(
      (e: KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
        const nextIdx = arrowTabIndex(e.key, isRTL, currentIdx, LAB_TABS.length);
        if (nextIdx === null) return;
        e.preventDefault();
        const target = LAB_TABS[nextIdx];
        if (!target) return;
        onSelectTab(target.id);
        tabRefs.current[nextIdx]?.focus();
      },
      [isRTL, onSelectTab]
    );

    return (
      <>
        <header
          className="atmo-hero-card"
          data-atmo="readiness"
          aria-label="מעבדת טכניקה"
          style={{ padding: '14px 16px' }}
        >
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="atmo-pill">
                <ShieldCheck size={14} aria-hidden="true" />
                <span>
                  <span dir="ltr" className="kinetic-number">
                    {SUPPORTED_EXERCISE_COUNT}
                  </span>{' '}
                  תרגילים נתמכים
                </span>
              </span>

              {averageScore !== null && (
                <span className="atmo-pill" aria-label={`דיוק טכניקה ממוצע: ${averageScore} אחוז`}>
                  <Activity size={14} aria-hidden="true" />
                  <span>
                    דיוק ממוצע{' '}
                    <span dir="ltr" className="kinetic-number">
                      {averageScore}%
                    </span>
                  </span>
                </span>
              )}
            </div>

            <div className="flex flex-col gap-0.5 text-start">
              <h1 className="fl-hero-title">מעבדת טכניקה</h1>
              <p
                style={{
                  margin: 0,
                  fontSize: '0.875rem',
                  lineHeight: 1.45,
                  textWrap: 'pretty',
                  color: 'var(--fs-muted)',
                }}
              >
                צילום חי או ניתוח סרטון מהגלריה ·{' '}
                <span dir="ltr" className="kinetic-number">
                  100%
                </span>{' '}
                פרטי במכשיר
              </p>
            </div>
          </div>
        </header>

        <div
          role="tablist"
          aria-label="תצוגות מעבדת טכניקה"
          className="grid grid-cols-2 gap-1 p-1 rounded-full fl-tab-bar"
        >
          {LAB_TABS.map((tab, idx) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                role="tab"
                id={`form-lab-tab-${tab.id}`}
                aria-selected={isActive}
                aria-controls={`form-lab-panel-${tab.id}`}
                tabIndex={isActive ? 0 : -1}
                onClick={() => onSelectTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`fc-btn-press fl-tab-btn inline-flex items-center justify-center gap-2 rounded-full whitespace-nowrap ${isActive ? 'fl-tab-btn--active' : ''}`.trim()}
              >
                {tab.id === 'practice' ? (
                  <Camera size={16} aria-hidden="true" />
                ) : (
                  <History size={16} aria-hidden="true" />
                )}
                <span>{tab.label}</span>
                {tab.id === 'history' && historyCount > 0 && (
                  <span
                    dir="ltr"
                    className="kinetic-number inline-flex items-center justify-center rounded-full px-2 py-0.5 text-xs font-bold"
                    style={{
                      background: isActive
                        ? 'color-mix(in srgb, var(--btn-primary-text) 18%, transparent)'
                        : 'var(--fs-surface)',
                      color: isActive ? 'var(--btn-primary-text)' : 'var(--fs-ink)',
                    }}
                  >
                    {historyCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </>
    );
  }
);

FormLabHero.displayName = 'FormLabHero';
