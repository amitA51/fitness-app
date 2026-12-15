// ============================================================================
// Canonical community post topics and filter definitions.
// Kept in a dedicated non-component module so Fast Refresh (`only-export-components`)
// stays clean on PostComposer and CommunityFeed.
// ============================================================================

/** Canonical community post topics (reused by PostComposer & CommunityFeed). */
export const POST_TOPICS = ['אימון', 'שיא אישי', 'תזונה', 'שאלה'] as const;

export type CommunityTopic = (typeof POST_TOPICS)[number];

export interface TopicFilterOption {
  id: CommunityTopic | null;
  label: string;
}

/** Feed topic filter strip options, led by "הכל" (all posts). */
export const COMMUNITY_TOPIC_FILTERS: ReadonlyArray<TopicFilterOption> = [
  { id: null, label: 'הכל' },
  ...POST_TOPICS.map((topic) => ({ id: topic, label: topic })),
];
