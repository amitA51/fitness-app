// ============================================================================
// barcodeFood — barcode scanning support + Open Food Facts lookup.
// ============================================================================
// Feeds the BarcodeScanner sheet in the Add-Meal flow. Detection uses the
// native BarcodeDetector API (Chrome/Android — the PWA's main target); the
// lookup maps an Open Food Facts per-100g product into the app's FoodItem
// shape so a scanned product behaves exactly like a library food (serving
// multiplier, macro math, save path).

import type { FoodItem } from '../types';
import { logger } from '../utils/logger';

// ---------------------------------------------------------------------------
// BarcodeDetector feature detection (not yet in TS DOM lib — typed minimally)
// ---------------------------------------------------------------------------

/** Retail food barcode formats we accept. */
export const BARCODE_FORMATS = ['ean_13', 'ean_8', 'upc_a'] as const;

export interface DetectedBarcode {
  rawValue: string;
  format: string;
}

export interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}

interface BarcodeDetectorCtor {
  new (options?: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats(): Promise<string[]>;
}

function getBarcodeDetectorCtor(): BarcodeDetectorCtor | null {
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return null;
  return (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector;
}

/**
 * True when the browser can camera-scan retail barcodes (BarcodeDetector
 * exists AND supports at least one EAN/UPC format). iOS Safari → false; the
 * scanner sheet then offers manual barcode entry only.
 */
export async function isBarcodeScanSupported(): Promise<boolean> {
  const ctor = getBarcodeDetectorCtor();
  if (!ctor) return false;
  try {
    const formats = await ctor.getSupportedFormats();
    return BARCODE_FORMATS.some((f) => formats.includes(f));
  } catch {
    return false;
  }
}

/** Build a detector limited to retail formats; null when unsupported. */
export function createBarcodeDetector(): BarcodeDetectorLike | null {
  const ctor = getBarcodeDetectorCtor();
  if (!ctor) return null;
  try {
    return new ctor({ formats: [...BARCODE_FORMATS] });
  } catch {
    return null;
  }
}

/** EAN-8 / UPC-A / EAN-13 (and GTIN-14) are 8–14 digits. */
export function isValidBarcode(code: string): boolean {
  return /^\d{8,14}$/.test(code.trim());
}

// ---------------------------------------------------------------------------
// Open Food Facts lookup
// ---------------------------------------------------------------------------

const OFF_BASE_URL = 'https://world.openfoodfacts.org/api/v2/product';
const OFF_FIELDS = 'product_name,product_name_he,nutriments,serving_size,brands';

export type BarcodeLookupResult =
  | { status: 'found'; food: FoodItem }
  | { status: 'not-found' }
  | { status: 'error' };

/** Read one per-100g nutriment; NaN / negative / non-numeric → null (rejected). */
function readNutriment(nutriments: Record<string, unknown>, key: string): number | null {
  const raw = nutriments[key];
  const n =
    typeof raw === 'number'
      ? raw
      : typeof raw === 'string' && raw.trim() !== ''
        ? Number(raw)
        : Number.NaN;
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

function readName(product: Record<string, unknown>, key: string): string | null {
  const v = product[key];
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
}

const SERVING_AMOUNT_RE =
  /(\d+(?:[.,]\d+)?)\s*(ml|מ["״']?ל|g|gr\.?|grams?|גרם|גר['׳]?|ג['׳]?)(?=$|[\s,.)/-])/i;

export interface ParsedServingSize {
  amount: number;
  unit: 'ג' | 'מ״ל';
  label: string;
}

/**
 * Parse a gram or ml quantity out of a serving description (Open Food Facts
 * `serving_size` like "30 g", "1 bar (45g)", "250 ml", or library strings like
 * "100ג"). Returns null when no realistic gram/ml quantity is present.
 */
export function parseServingSizeGrams(raw: unknown): ParsedServingSize | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.match(SERVING_AMOUNT_RE);
  if (!match?.[1] || !match[2]) return null;
  const amount = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 2000) return null;
  const unitToken = match[2].toLowerCase();
  const unit: 'ג' | 'מ״ל' = unitToken === 'ml' || unitToken.includes('ל') ? 'מ״ל' : 'ג';
  const roundedAmount = Math.round(amount * 10) / 10;
  return { amount: roundedAmount, unit, label: `${roundedAmount}${unit}` };
}

/**
 * Map an Open Food Facts product payload to the app's FoodItem.
 * Uses Open Food Facts `serving_size` when a valid gram/ml quantity is present
 * (scaling per-100g nutriments cleanly so calorie-dense products like 15g peanut
 * butter or 45g bars log natively per serving), and falls back to the standard
 * per-100g ("100ג") basis when `serving_size` is absent or unparseable.
 *
 * Validation: calories (energy-kcal_100g) are REQUIRED — missing/NaN/negative
 * → null (treated as not-found). Other macros are rejected to 0 when invalid.
 */
export function mapOffProductToFood(barcode: string, product: unknown): FoodItem | null {
  if (!product || typeof product !== 'object') return null;
  const p = product as Record<string, unknown>;

  const nutriments =
    p.nutriments && typeof p.nutriments === 'object'
      ? (p.nutriments as Record<string, unknown>)
      : null;
  if (!nutriments) return null;

  const calories100 = readNutriment(nutriments, 'energy-kcal_100g');
  if (calories100 === null) return null;

  const protein100 = readNutriment(nutriments, 'proteins_100g') ?? 0;
  const carbs100 = readNutriment(nutriments, 'carbohydrates_100g') ?? 0;
  const fat100 = readNutriment(nutriments, 'fat_100g') ?? 0;
  const fiber100 = readNutriment(nutriments, 'fiber_100g') ?? 0;

  // Hebrew name first (Hebrew-first product), then the generic name.
  const name = readName(p, 'product_name_he') ?? readName(p, 'product_name') ?? `מוצר ${barcode}`;
  // OFF brands is a comma-separated list — keep the first one.
  const brand = readName(p, 'brands')?.split(',')[0]?.trim();

  const parsedServing = parseServingSizeGrams(p.serving_size);
  const scale = parsedServing ? parsedServing.amount / 100 : 1;
  const servingSize = parsedServing ? parsedServing.label : '100ג';

  const round1 = (n: number) => Math.round(n * 10) / 10;
  return {
    // Deterministic id: re-scanning the same product merges into one row
    // (handleAddFood dedupes by id and bumps servings).
    id: `off-${barcode}`,
    name,
    ...(brand ? { brand } : {}),
    calories: Math.round(calories100 * scale),
    protein: round1(protein100 * scale),
    carbs: round1(carbs100 * scale),
    fat: round1(fat100 * scale),
    fiber: round1(fiber100 * scale),
    servingSize,
    servings: 1,
    barcode,
  };
}

/**
 * Look up a barcode on Open Food Facts (free, no key).
 * - found      → mapped FoodItem
 * - not-found  → unknown product, or product without usable calorie data
 * - error      → network/HTTP failure (caller offers retry)
 */
export async function lookupBarcodeFood(barcode: string): Promise<BarcodeLookupResult> {
  const code = barcode.trim();
  if (!isValidBarcode(code)) return { status: 'not-found' };

  let response: Response;
  try {
    response = await fetch(`${OFF_BASE_URL}/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`);
  } catch (error) {
    logger.app.error('Barcode lookup network failure', error);
    return { status: 'error' };
  }

  // OFF answers unknown barcodes with HTTP 404 (+ status:0 body).
  if (response.status === 404) return { status: 'not-found' };
  if (!response.ok) {
    logger.app.error('Barcode lookup HTTP failure', { httpStatus: response.status });
    return { status: 'error' };
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch (error) {
    logger.app.error('Barcode lookup returned invalid JSON', error);
    return { status: 'error' };
  }

  const envelope = data as { status?: unknown; product?: unknown } | null;
  if (!envelope || typeof envelope !== 'object') return { status: 'error' };
  if (envelope.status !== 1 || !envelope.product) return { status: 'not-found' };

  const food = mapOffProductToFood(code, envelope.product);
  return food ? { status: 'found', food } : { status: 'not-found' };
}
