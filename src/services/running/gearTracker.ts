// ============================================================================
// Running Shoes / Gear Mileage Tracker — schema-versioned localStorage store
// + automatic accumulated km computation from logged running sessions.
// ============================================================================

import { useEffect, useState } from 'react';
import type { WorkoutSession } from '../../types';
import { datedEfforts } from '../../utils/cardio/stats';
import { toLocalDateStr } from '../../utils/dateUtils';
import { generateId } from '../../utils/id';

export const CARDIO_GEAR_STORAGE_KEY = 'sparkos_running_gear_v1';
export const GEAR_SCHEMA_VERSION = 1;
export const DEFAULT_SHOE_MAX_KM = 600;
export const MIN_SHOE_MAX_KM = 50;
export const MAX_SHOE_MAX_KM = 5000;
export const MAX_STARTING_KM = 5000;

export const WEAR_WARN_THRESHOLD = 0.8;
export const WEAR_REPLACE_THRESHOLD = 0.95;

const GEAR_EVENT = 'sparkos-running-gear-changed';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type ShoeWearStatus = 'good' | 'warn' | 'replace';

export interface RunningShoe {
  id: string;
  /** Shoe name / model (e.g. "Pegasus 41"). */
  name: string;
  /** Optional brand (e.g. "Nike", "ASICS"). */
  brand?: string;
  /** Kilometres already logged on the shoe before tracking began. */
  startingKm: number;
  /** Replacement limit in km (default 600). */
  maxKm: number;
  /** Whether the shoe is retired from active rotation. */
  retired: boolean;
  /** Local YYYY-MM-DD start date; runs on or after this date count toward mileage. */
  addedAt: string;
  /** Local YYYY-MM-DD retirement date; freezes logged mileage when retired. */
  retiredAt?: string;
}

interface GearStoreEnvelope {
  version: typeof GEAR_SCHEMA_VERSION;
  shoes: RunningShoe[];
}

export interface NewShoeInput {
  name: string;
  brand?: string;
  startingKm?: number;
  maxKm?: number;
  addedAt?: string;
}

export interface UpdateShoeInput {
  name?: string;
  /** Empty string clears the brand. */
  brand?: string;
  startingKm?: number;
  maxKm?: number;
  addedAt?: string;
}

export interface ShoeMileageSummary {
  shoe: RunningShoe;
  /** Kilometres from logged running sessions on or after `shoe.addedAt`. */
  loggedRunKm: number;
  /** Number of logged running efforts counted toward this shoe. */
  runCount: number;
  /** Total km = startingKm + loggedRunKm. */
  totalKm: number;
  /** Remaining km until replacement limit (clamped >= 0). */
  remainingKm: number;
  /** Raw ratio totalKm / maxKm (can exceed 1). */
  wearRatio: number;
  /** Clamped 0–1 value for GPU scaleX progress bar fill. */
  fillScale: number;
  /** Rounded percentage (e.g. 41 for 41%). */
  wearPercent: number;
  status: ShoeWearStatus;
}

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const parts = value.split('-').map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (y === undefined || m === undefined || d === undefined) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function roundKm(km: number): number {
  return Math.round(km * 100) / 100;
}

function clampStartingKm(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0;
  return roundKm(Math.min(MAX_STARTING_KM, value));
}

function clampMaxKm(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_SHOE_MAX_KM;
  }
  return Math.round(Math.min(MAX_SHOE_MAX_KM, Math.max(MIN_SHOE_MAX_KM, value)));
}

function sanitizeShoe(raw: unknown): RunningShoe | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : null;
  const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : null;
  if (!id || !name) return null;

  const brand = typeof obj.brand === 'string' && obj.brand.trim() ? obj.brand.trim() : undefined;
  const addedAt = isValidIsoDate(obj.addedAt) ? obj.addedAt : toLocalDateStr(new Date());
  const retired = Boolean(obj.retired);
  const retiredAt = retired && isValidIsoDate(obj.retiredAt) ? obj.retiredAt : undefined;

  return {
    id,
    name,
    ...(brand ? { brand } : {}),
    startingKm: clampStartingKm(obj.startingKm),
    maxKm: clampMaxKm(obj.maxKm),
    retired,
    addedAt,
    ...(retiredAt ? { retiredAt } : {}),
  };
}

/** Parses and validates raw JSON from localStorage; malformed data safely yields []. */
export function parseGearStore(raw: string | null): RunningShoe[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
    const env = parsed as Partial<GearStoreEnvelope>;
    if (env.version !== GEAR_SCHEMA_VERSION || !Array.isArray(env.shoes)) return [];

    const out: RunningShoe[] = [];
    const seen = new Set<string>();
    for (const item of env.shoes) {
      const shoe = sanitizeShoe(item);
      if (shoe && !seen.has(shoe.id)) {
        seen.add(shoe.id);
        out.push(shoe);
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function readShoes(): RunningShoe[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    return parseGearStore(localStorage.getItem(CARDIO_GEAR_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function writeShoes(shoes: readonly RunningShoe[]): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    const envelope: GearStoreEnvelope = {
      version: GEAR_SCHEMA_VERSION,
      shoes: [...shoes],
    };
    localStorage.setItem(CARDIO_GEAR_STORAGE_KEY, JSON.stringify(envelope));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(GEAR_EVENT));
    }
    return true;
  } catch {
    return false;
  }
}

/** Adds a new running shoe and persists to localStorage. Returns the updated list. */
export function addShoe(input: NewShoeInput, now: Date = new Date()): RunningShoe[] {
  const trimmedName = input.name.trim();
  if (!trimmedName) return readShoes();

  const brand = input.brand?.trim();
  const addedAt = isValidIsoDate(input.addedAt) ? input.addedAt : toLocalDateStr(now);
  const nextShoe: RunningShoe = {
    id: generateId('shoe'),
    name: trimmedName,
    ...(brand ? { brand } : {}),
    startingKm: clampStartingKm(input.startingKm ?? 0),
    maxKm: clampMaxKm(input.maxKm ?? DEFAULT_SHOE_MAX_KM),
    retired: false,
    addedAt,
  };

  const next = [nextShoe, ...readShoes()];
  writeShoes(next);
  return next;
}

/** Updates an existing shoe by id and persists to localStorage. */
export function updateShoe(id: string, patch: UpdateShoeInput): RunningShoe[] {
  const current = readShoes();
  const next = current.map((shoe) => {
    if (shoe.id !== id) return shoe;
    const name = patch.name !== undefined ? patch.name.trim() || shoe.name : shoe.name;
    const nextBrand = patch.brand !== undefined ? patch.brand.trim() || undefined : shoe.brand;
    const startingKm =
      patch.startingKm !== undefined ? clampStartingKm(patch.startingKm) : shoe.startingKm;
    const maxKm = patch.maxKm !== undefined ? clampMaxKm(patch.maxKm) : shoe.maxKm;
    const addedAt =
      patch.addedAt !== undefined && isValidIsoDate(patch.addedAt) ? patch.addedAt : shoe.addedAt;

    return {
      id: shoe.id,
      name,
      ...(nextBrand ? { brand: nextBrand } : {}),
      startingKm,
      maxKm,
      retired: shoe.retired,
      addedAt,
      ...(shoe.retiredAt ? { retiredAt: shoe.retiredAt } : {}),
    };
  });

  writeShoes(next);
  return next;
}

/** Marks a shoe as retired (freezing its logged mileage date) or restores it to active rotation. */
export function setShoeRetired(
  id: string,
  retired: boolean,
  now: Date = new Date()
): RunningShoe[] {
  const current = readShoes();
  const today = toLocalDateStr(now);
  const next = current.map((shoe) => {
    if (shoe.id !== id) return shoe;
    if (retired) {
      return {
        ...shoe,
        retired: true,
        retiredAt: today,
      };
    }
    const { retiredAt: _removed, ...rest } = shoe;
    return {
      ...rest,
      retired: false,
    };
  });

  writeShoes(next);
  return next;
}

/** Removes a shoe permanently from storage. */
export function deleteShoe(id: string): RunningShoe[] {
  const next = readShoes().filter((shoe) => shoe.id !== id);
  writeShoes(next);
  return next;
}

/** Classifies shoe wear level: good (<=80%), warn (>80%), replace (>95%). */
export function shoeWearStatus(wearRatio: number): ShoeWearStatus {
  if (wearRatio > WEAR_REPLACE_THRESHOLD) return 'replace';
  if (wearRatio > WEAR_WARN_THRESHOLD) return 'warn';
  return 'good';
}

/**
 * Calculates accumulated mileage for one shoe from all completed running
 * efforts on or after `shoe.addedAt` (and on or before `shoe.retiredAt` if retired).
 */
export function computeShoeMileage(
  shoe: RunningShoe,
  sessions: readonly WorkoutSession[]
): ShoeMileageSummary {
  let loggedRunKm = 0;
  let runCount = 0;

  for (const effort of datedEfforts(sessions)) {
    if (effort.discipline !== 'running' || effort.distanceKm <= 0) continue;
    if (effort.date < shoe.addedAt) continue;
    if (shoe.retired && shoe.retiredAt && effort.date > shoe.retiredAt) continue;
    loggedRunKm += effort.distanceKm;
    runCount += 1;
  }

  const cleanLoggedKm = roundKm(loggedRunKm);
  const totalKm = roundKm(shoe.startingKm + cleanLoggedKm);
  const remainingKm = Math.max(0, roundKm(shoe.maxKm - totalKm));
  const wearRatio = shoe.maxKm > 0 ? totalKm / shoe.maxKm : 0;
  const fillScale = Math.min(1, Math.max(0, Number.isFinite(wearRatio) ? wearRatio : 0));
  const wearPercent = Math.max(0, Math.round(wearRatio * 100));

  return {
    shoe,
    loggedRunKm: cleanLoggedKm,
    runCount,
    totalKm,
    remainingKm,
    wearRatio,
    fillScale,
    wearPercent,
    status: shoeWearStatus(wearRatio),
  };
}

/** Computes mileage summaries for every tracked shoe, keeping active shoes first. */
export function computeAllShoeMileages(
  shoes: readonly RunningShoe[],
  sessions: readonly WorkoutSession[]
): ShoeMileageSummary[] {
  const efforts = datedEfforts(sessions).filter(
    (e) => e.discipline === 'running' && e.distanceKm > 0
  );

  const summarize = (shoe: RunningShoe): ShoeMileageSummary => {
    let loggedRunKm = 0;
    let runCount = 0;
    for (const effort of efforts) {
      if (effort.date < shoe.addedAt) continue;
      if (shoe.retired && shoe.retiredAt && effort.date > shoe.retiredAt) continue;
      loggedRunKm += effort.distanceKm;
      runCount += 1;
    }
    const cleanLoggedKm = roundKm(loggedRunKm);
    const totalKm = roundKm(shoe.startingKm + cleanLoggedKm);
    const remainingKm = Math.max(0, roundKm(shoe.maxKm - totalKm));
    const wearRatio = shoe.maxKm > 0 ? totalKm / shoe.maxKm : 0;
    const fillScale = Math.min(1, Math.max(0, Number.isFinite(wearRatio) ? wearRatio : 0));
    const wearPercent = Math.max(0, Math.round(wearRatio * 100));

    return {
      shoe,
      loggedRunKm: cleanLoggedKm,
      runCount,
      totalKm,
      remainingKm,
      wearRatio,
      fillScale,
      wearPercent,
      status: shoeWearStatus(wearRatio),
    };
  };

  const active: ShoeMileageSummary[] = [];
  const retired: ShoeMileageSummary[] = [];
  for (const shoe of shoes) {
    const summary = summarize(shoe);
    if (shoe.retired) retired.push(summary);
    else active.push(summary);
  }
  return [...active, ...retired];
}

/** Live React hook for tracked running shoes — stays in sync across tabs and edits. */
export function useRunningGear(): RunningShoe[] {
  const [shoes, setShoes] = useState<RunningShoe[]>(readShoes);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reload = () => setShoes(readShoes());
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === CARDIO_GEAR_STORAGE_KEY) reload();
    };
    window.addEventListener(GEAR_EVENT, reload);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(GEAR_EVENT, reload);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  return shoes;
}
