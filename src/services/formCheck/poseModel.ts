// ============================================================================
// formCheck/poseModel — loads Google MediaPipe Pose Landmarker on the device.
// ----------------------------------------------------------------------------
// Everything is served from our own origin (the CSP allows no third-party
// scripts, and the camera frames must never leave the phone): the WASM engine
// is bundled from @mediapipe/tasks-vision (Apache-2.0) through Vite `?url`
// imports, and the float16 v1 pose models live in public/pose/:
//   - 'accurate' (default): full model (~9.4 MB) — far better wrist/arm
//     tracking behind weight plates and higher 3D stability.
//   - 'fast': lite model (~5.8 MB) — lighter option for older devices and
//     automatic offline fallback if only lite is cached.
// All of it is fetched only when the trainee first opens the camera, then
// cached on demand by the service worker.
// ============================================================================

import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import type { Landmark } from './geometry';
import type { Point3 } from './jointCounter';

export type PoseModelQuality = 'accurate' | 'fast';

// Versioned file names: the service worker caches them for 90 days, so a new
// model must get a new name rather than replace these.
export const POSE_MODEL_URLS: Readonly<Record<PoseModelQuality, string>> = {
  accurate: '/pose/pose_landmarker_full_f16_v1.task',
  fast: '/pose/pose_landmarker_lite_f16_v1.task',
};

export const POSE_MODEL_URL = POSE_MODEL_URLS.accurate;

/** First-load download by quality tier, shown on the camera setup screen (engine + model). */
export const POSE_DOWNLOAD_MB_BY_QUALITY: Readonly<Record<PoseModelQuality, number>> = {
  accurate: 24,
  fast: 20,
};

/** Default first-load download (accurate model + WASM engine). */
export const POSE_DOWNLOAD_MB = POSE_DOWNLOAD_MB_BY_QUALITY.accurate;

export interface PoseModel {
  detect(frame: HTMLVideoElement, timestampMs: number): readonly Landmark[] | null;
  /** The 3D "world" skeleton (metres) of the last detect() — null when nobody was found. */
  readonly world: readonly Point3[] | null;
  readonly onCpu: boolean;
  /** Active model tier ('accurate' full or 'fast' lite, including after fallback). */
  readonly quality?: PoseModelQuality;
}

let loading: Promise<PoseModel> | null = null;
let requestedQuality: PoseModelQuality | null = null;
let loadedQuality: PoseModelQuality | null = null;
let activeClose: (() => void) | null = null;
let loadGen = 0;

// One detector serves the live camera and video files alike; MediaPipe
// demands strictly increasing timestamps across both.
let lastTs = 0;
const stamp = (x: number): number => {
  lastTs = Math.max(lastTs + 1, Math.round(x));
  return lastTs;
};

/** Tuned MediaPipe confidence thresholds to reject background gym-goers cleanly. */
export const POSE_CONFIDENCE_THRESHOLDS = {
  minPoseDetectionConfidence: 0.55,
  minPosePresenceConfidence: 0.55,
  minTrackingConfidence: 0.6,
} as const;

async function create(delegate: 'GPU' | 'CPU', quality: PoseModelQuality): Promise<PoseLandmarker> {
  const { PoseLandmarker: Landmarker } = await import('@mediapipe/tasks-vision');
  return Landmarker.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath },
    {
      baseOptions: { modelAssetPath: POSE_MODEL_URLS[quality], delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      ...POSE_CONFIDENCE_THRESHOLDS,
    }
  );
}

async function createWithFallbackDelegate(
  quality: PoseModelQuality
): Promise<{ lm: PoseLandmarker; onCpu: boolean }> {
  try {
    return { lm: await create('GPU', quality), onCpu: false };
  } catch {
    return { lm: await create('CPU', quality), onCpu: true };
  }
}

function clearIfCurrent(gen: number): void {
  if (loadGen !== gen) return;
  loading = null;
  requestedQuality = null;
  loadedQuality = null;
  activeClose = null;
}

/**
 * Load once per app session for the requested quality tier (default `'accurate'`).
 * Switching quality cleanly closes the previous detector and loads the new one.
 * Tries the GPU first and falls back to CPU (at load time and on frame errors);
 * if `'accurate'` fails to load (e.g. offline when only `lite` is cached),
 * automatically falls back to `'fast'` before throwing.
 */
export function loadPoseModel(quality: PoseModelQuality = 'accurate'): Promise<PoseModel> {
  if (loading && (requestedQuality === quality || loadedQuality === quality)) {
    return loading;
  }

  const gen = ++loadGen;
  if (activeClose) {
    const closePrev = activeClose;
    activeClose = null;
    closePrev();
  }
  requestedQuality = quality;
  loadedQuality = null;

  loading = (async () => {
    let lm: PoseLandmarker;
    let onCpu: boolean;
    let actualQuality: PoseModelQuality = quality;
    try {
      ({ lm, onCpu } = await createWithFallbackDelegate(quality));
    } catch (err) {
      if (quality !== 'accurate') throw err;
      ({ lm, onCpu } = await createWithFallbackDelegate('fast'));
      actualQuality = 'fast';
    }

    if (gen !== loadGen) {
      try {
        lm.close();
      } catch {
        // Ignore close error on superseded detector.
      }
      if (loading) return loading;
      throw new Error('pose model superseded');
    }

    loadedQuality = actualQuality;
    let swapping: Promise<void> | null = null;
    let broken = false;
    let closed = false;
    let world: readonly Point3[] | null = null;

    activeClose = () => {
      closed = true;
      try {
        lm.close();
      } catch {
        // Ignore close error on already-closed detector.
      }
    };

    const model: PoseModel = {
      get onCpu() {
        return onCpu;
      },
      get world() {
        return world;
      },
      get quality() {
        return actualQuality;
      },
      detect(frame, timestampMs) {
        world = null;
        if (broken || closed) throw new Error('pose model unavailable');
        if (swapping) return null;
        try {
          const res = lm.detectForVideo(frame, stamp(timestampMs));
          const first = res.landmarks?.[0];
          if (!first) return null;
          const rawWorld = res.worldLandmarks?.[0];
          if (rawWorld) {
            const wLen = rawWorld.length;
            const nextWorld = new Array<Point3>(wLen);
            for (let i = 0; i < wLen; i++) {
              const p = rawWorld[i];
              if (p) nextWorld[i] = { x: p.x, y: p.y, z: p.z };
            }
            world = nextWorld;
          } else {
            world = null;
          }
          const len = first.length;
          const out = new Array<Landmark>(len);
          for (let i = 0; i < len; i++) {
            const p = first[i];
            if (p) out[i] = { x: p.x, y: p.y, visibility: p.visibility ?? 1 };
          }
          return out;
        } catch (err) {
          if (onCpu) {
            try {
              lm.close();
            } catch {
              // Ignore close error on already-failed detector.
            }
            clearIfCurrent(gen); // next open starts a fresh detector
            throw err;
          }
          onCpu = true;
          swapping = create('CPU', actualQuality)
            .then((cpu) => {
              if (closed) {
                try {
                  cpu.close();
                } catch {
                  // Ignore close error on superseded detector.
                }
                return;
              }
              try {
                lm.close();
              } catch {
                // Ignore close error on failed GPU detector.
              }
              lm = cpu;
            })
            .catch(() => {
              // Neither GPU nor CPU works on this device: report it instead of
              // returning "nobody in frame" forever. The next open retries.
              broken = true;
              clearIfCurrent(gen);
            })
            .finally(() => {
              swapping = null;
            });
          return null;
        }
      },
    };
    return model;
  })().catch((err: unknown) => {
    clearIfCurrent(gen); // let the next tap retry (e.g. it was offline)
    throw err;
  });

  return loading;
}
