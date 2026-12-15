// ============================================================================
// COACH CLIENTS — reducer, tag/bucket summarization & roster filtering/sorting
// ============================================================================

import {
  type ClientOverviewRow,
  type RosterBucket,
  type RosterEntry,
  attentionRank,
  bucketRank,
} from '../../services/coach/coachAnalytics';
import type { CommandFilter, SortMode } from './CoachClientsControls';
import type { RosterSignals } from './rosterSignals';

export interface ClientsRouteState {
  bucket?: RosterBucket;
  filter?: CommandFilter;
}

export interface RosterUiState {
  resumingId: string | null;
  search: string;
  activeTag: string | null;
  activeBucket: RosterBucket | null;
  commandFilter: CommandFilter | null;
  sort: SortMode;
  selectMode: boolean;
  selected: Set<string>;
}

export type RosterUiAction =
  | { type: 'setResuming'; id: string | null }
  | { type: 'setSearch'; value: string }
  | { type: 'setTag'; value: string | null }
  | { type: 'setBucket'; value: RosterBucket | null }
  | { type: 'setSort'; value: SortMode }
  | { type: 'clearFilter' }
  | { type: 'enterSelect' }
  | { type: 'exitSelect' }
  | { type: 'setSelected'; next: Set<string> };

export function createInitialRosterUiState(routeState: ClientsRouteState | null): RosterUiState {
  return {
    resumingId: null,
    search: '',
    activeTag: null,
    activeBucket: routeState?.bucket ?? null,
    commandFilter: routeState?.filter ?? null,
    sort: 'attention',
    selectMode: false,
    selected: new Set<string>(),
  };
}

export function rosterUiReducer(state: RosterUiState, action: RosterUiAction): RosterUiState {
  switch (action.type) {
    case 'setResuming':
      return { ...state, resumingId: action.id };
    case 'setSearch':
      return { ...state, search: action.value };
    case 'setTag':
      return { ...state, activeTag: action.value };
    case 'setBucket':
      return { ...state, activeBucket: action.value, commandFilter: null };
    case 'setSort':
      return { ...state, sort: action.value };
    case 'clearFilter':
      return { ...state, search: '', activeTag: null, activeBucket: null, commandFilter: null };
    case 'enterSelect':
      return { ...state, selectMode: true };
    case 'exitSelect':
      return { ...state, selectMode: false, selected: new Set() };
    case 'setSelected':
      return { ...state, selected: action.next };
  }
}

export interface RosterTagsAndBuckets {
  allTags: string[];
  bucketCounts: Record<RosterBucket, number>;
  clientTagSets: Map<string, Set<string>>;
}

export function summarizeRosterTagsAndBuckets(rows: readonly RosterEntry[]): RosterTagsAndBuckets {
  const tagSet = new Set<string>();
  const clientTagSets = new Map<string, Set<string>>();
  const counts: Record<RosterBucket, number> = { on_track: 0, attention: 0, at_risk: 0 };
  for (const r of rows) {
    counts[r.standing.bucket] += 1;
    const tags = r.client.tags ?? [];
    if (tags.length > 0) {
      const perClient = new Set<string>(tags);
      clientTagSets.set(r.client.clientId, perClient);
      for (const t of tags) tagSet.add(t);
    }
  }
  const allTags = Array.from(tagSet);
  allTags.sort();
  return { allTags, bucketCounts: counts, clientTagSets };
}

export function filterAndSortRoster(params: {
  rows: readonly RosterEntry[];
  clientTagSets: Map<string, Set<string>>;
  search: string;
  activeTag: string | null;
  activeBucket: RosterBucket | null;
  commandFilter: CommandFilter | null;
  sort: SortMode;
  signals: RosterSignals;
  signalsLoading: boolean;
}): RosterEntry[] {
  const {
    rows,
    clientTagSets,
    search,
    activeTag,
    activeBucket,
    commandFilter,
    sort,
    signals,
    signalsLoading,
  } = params;
  const q = search.toLowerCase();
  const list: RosterEntry[] = [];
  for (const r of rows) {
    if (q && !(r.client.clientProfile?.displayName ?? '').toLowerCase().includes(q)) continue;
    if (activeTag && !clientTagSets.get(r.client.clientId)?.has(activeTag)) continue;
    if (activeBucket && r.standing.bucket !== activeBucket) continue;
    if (commandFilter === 'needs_attention' && r.standing.bucket === 'on_track') continue;
    if (commandFilter === 'due_today' && !signalsLoading) {
      const today = signals.scheduledToday[r.client.clientId];
      if (!((today?.planned ?? 0) > 0 || (today?.done ?? 0) > 0)) continue;
    }
    if (commandFilter === 'trained_today' && !signalsLoading) {
      if ((signals.scheduledToday[r.client.clientId]?.done ?? 0) <= 0) continue;
    }
    list.push(r);
  }

  if (sort === 'name') {
    list.sort((a, b) =>
      (a.client.clientProfile?.displayName ?? '').localeCompare(
        b.client.clientProfile?.displayName ?? '',
        'he'
      )
    );
  } else if (sort === 'activity') {
    const lastWorkout = (r: ClientOverviewRow) =>
      r.analytics.lastActivity ? new Date(r.analytics.lastActivity).getTime() : null;
    const joined = (r: ClientOverviewRow) =>
      new Date(r.client.consentAt ?? r.client.createdAt ?? 0).getTime();
    list.sort((a, b) => {
      const la = lastWorkout(a);
      const lb = lastWorkout(b);
      if (la !== null && lb !== null) return lb - la;
      if (la !== null) return -1;
      if (lb !== null) return 1;
      return joined(b) - joined(a);
    });
  } else {
    const unread = (r: ClientOverviewRow) =>
      signalsLoading ? 0 : (signals.unreadByClient[r.client.clientId] ?? 0);
    list.sort((a, b) => {
      const byBucket = bucketRank(b.standing.bucket) - bucketRank(a.standing.bucket);
      if (byBucket !== 0) return byBucket;
      const ua = unread(a);
      const ub = unread(b);
      if (ua > 0 || ub > 0) {
        if (ub !== ua) return ub - ua;
      }
      return attentionRank(b.analytics) - attentionRank(a.analytics);
    });
  }
  return list;
}
