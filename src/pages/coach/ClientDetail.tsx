// ============================================================================
// CLIENT DETAIL (Client 360) — Fresh Steel / Obsidian design system
// ============================================================================

import { m } from 'framer-motion';
import { FileText, MessageSquare } from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { EASE_OUT } from '../../components/motion/easings';
import { Button } from '../../components/ui/Button';
import { NUTRITION_TRAINEE_UI_ENABLED } from '../../constants/featureFlags';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { SegmentedControl } from '../progress/components/SegmentedControl';
import { CoachPage, ListSkeleton, Section, SectionError } from './_shared';
import { CommsTab } from './client/tabs/CommsTab';
import { MetricsTab } from './client/tabs/MetricsTab';
import { NutritionTab } from './client/tabs/NutritionTab';
import { OverviewTab } from './client/tabs/OverviewTab';
import { TrainingTab } from './client/tabs/TrainingTab';
import { useClientData } from './client/useClientData';

const STATUS_LABEL: Record<string, string> = {
  pending: 'ממתין',
  active: 'פעיל',
  paused: 'מושהה',
  ended: 'הסתיים',
};

type TabKey = 'overview' | 'training' | 'nutrition' | 'metrics' | 'comms';

const TABS: readonly { key: TabKey; label: string }[] = [
  { key: 'overview', label: 'סקירה' },
  { key: 'training', label: 'אימונים' },
  { key: 'nutrition', label: 'תזונה' },
  { key: 'metrics', label: 'מדדים' },
  { key: 'comms', label: 'תקשורת' },
];

const TAB_PREFIX = 'client360';

export default function ClientDetail() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabKey>('overview');
  const tabs = NUTRITION_TRAINEE_UI_ENABLED ? TABS : TABS.filter((t) => t.key !== 'nutrition');
  const data = useClientData(id);
  const reduced = useReducedMotion();

  const name = data.link?.clientProfile?.displayName ?? 'מתאמן';
  const subtitle =
    data.link && data.link.status !== 'active'
      ? `מצב: ${STATUS_LABEL[data.link.status] ?? data.link.status}`
      : undefined;
  const latestWeight = data.weights[0]?.weight;

  const headerActions = (
    <div className="flex items-center gap-2 shrink-0">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        aria-label="דוח התקדמות למתאמן"
        onClick={() => navigate(`/coach/clients/${id}/report`)}
        className="whitespace-nowrap"
      >
        <FileText size={16} aria-hidden="true" />
        דוח התקדמות
      </Button>
      <Button
        type="button"
        variant="primary"
        size="icon"
        aria-label="שליחת הודעה למתאמן"
        onClick={() => navigate(`/coach/messages/${id}`)}
      >
        <MessageSquare size={18} aria-hidden="true" />
      </Button>
    </div>
  );

  return (
    <CoachPage title={name} subtitle={subtitle} actions={headerActions}>
      <div className="mb-5">
        <SegmentedControl
          options={tabs}
          value={tab}
          onChange={setTab}
          ariaLabel="ניווט בפרופיל המתאמן"
          idPrefix={TAB_PREFIX}
        />
        <div aria-hidden="true" className="h-0.5 mt-2 bg-[var(--fs-surface-2)] overflow-hidden">
          {data.isLoading && data.link !== null && <TabLoadingBar />}
        </div>
      </div>

      {data.error && data.link === null ? (
        <SectionError onRetry={data.reload} />
      ) : data.isLoading && data.link === null ? (
        <ListSkeleton rows={5} />
      ) : (
        <TabPanel tab={tab} prefix={TAB_PREFIX} reduced={reduced}>
          {tab === 'overview' && (
            <OverviewTab
              clientId={id}
              link={data.link}
              analytics={data.analytics}
              latestWeight={latestWeight}
              weights={data.weights}
              onMessage={() => navigate(`/coach/messages/${id}`)}
              onPaused={() => navigate('/coach')}
              onResumed={data.reload}
            />
          )}
          {tab === 'training' && (
            <TrainingTab
              clientId={id}
              analytics={data.analytics}
              sessions={data.sessions}
              sessionsLoading={data.sessionsLoading ?? data.isLoading}
              sessionsError={data.sessionsError ?? null}
              onReloadSessions={data.reloadSessions}
              onSessionSaved={data.reloadSessions}
            />
          )}
          {tab === 'nutrition' && (
            <NutritionTab
              clientId={id}
              nutrition={data.nutrition}
              assignments={data.assignments}
              loading={data.nutritionLoading}
              error={data.nutritionError}
              onReload={data.reloadNutrition}
              onNutritionSaved={data.reloadNutrition}
            />
          )}
          {tab === 'metrics' && (
            <>
              {data.weightsError && (
                <Section title="משקל גוף">
                  <SectionError onRetry={data.reloadWeights} />
                </Section>
              )}
              <MetricsTab
                clientId={id}
                weights={data.weights}
                measurements={data.measurements}
                prs={data.prs}
                measurementsLoading={data.measurementsLoading}
                measurementsError={data.measurementsError}
                onReloadMeasurements={data.reloadMeasurements}
                prsLoading={data.prsLoading}
                prsError={data.prsError}
                onReloadPrs={data.reloadPrs}
                onWeightSaved={data.reloadWeights}
              />
            </>
          )}
          {tab === 'comms' && (
            <>
              {(data.checkInsError || data.assignmentsError || data.sessionsError) && (
                <Section title="טעינת ציר הפעילות">
                  <SectionError
                    onRetry={() => {
                      data.reloadCheckIns?.();
                      data.reloadAssignments?.();
                      data.reloadSessions();
                    }}
                  />
                </Section>
              )}
              <CommsTab
                clientId={id}
                link={data.link}
                sessions={data.sessions}
                checkIns={data.checkIns}
                assignments={data.assignments}
              />
            </>
          )}
        </TabPanel>
      )}
    </CoachPage>
  );
}

function TabPanel({
  tab,
  prefix,
  reduced,
  children,
}: {
  tab: string;
  prefix: string;
  reduced: boolean;
  children: React.ReactNode;
}) {
  const common = {
    role: 'tabpanel' as const,
    id: `${prefix}-panel-${tab}`,
    'aria-labelledby': `${prefix}-tab-${tab}`,
    tabIndex: 0,
    className: 'focus-ring rounded-sm',
  };

  if (reduced) {
    return <div {...common}>{children}</div>;
  }

  return (
    <m.div
      key={tab}
      {...common}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: EASE_OUT }}
    >
      {children}
    </m.div>
  );
}

function TabLoadingBar() {
  const reduced = useReducedMotion();
  if (reduced) {
    return <div className="h-full bg-[var(--fs-accent)] opacity-60" />;
  }
  return (
    <m.div
      className="h-full w-2/5 bg-[var(--fs-accent)]"
      initial={{ x: '-100%' }}
      animate={{ x: '320%' }}
      transition={{ duration: 1.1, repeat: Number.POSITIVE_INFINITY, ease: 'easeInOut' }}
    />
  );
}
