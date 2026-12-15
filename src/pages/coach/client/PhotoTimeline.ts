// Pure TypeScript facade so external callers (e.g. BodyTab.tsx) keep importing
// both components and pure helpers from './PhotoTimeline' with 0 fast-refresh errors.

export { default, Lightbox, PhotoCard, PhotoTimeline } from './PhotoTimelineView';
export { flattenPhotos, type TimelinePhoto } from './photoTimelineUtils';
