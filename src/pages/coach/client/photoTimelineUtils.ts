import type { PhotoRef } from '../../../services/coach/checkInService';

/** One photo flattened out of its check-in, carrying the check-in's date. */
export interface TimelinePhoto {
  ref: PhotoRef;
  date: string;
  /** Stable key — the storage path is unique per photo. */
  key: string;
}

/** Flatten check-ins (already newest-first) into a photo list, newest-first. */
export function flattenPhotos(
  checkIns: Array<{ date: string; photos: PhotoRef[] }>
): TimelinePhoto[] {
  return checkIns.flatMap((ci) => ci.photos.map((ref) => ({ ref, date: ci.date, key: ref.path })));
}
