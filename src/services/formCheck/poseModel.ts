// ============================================================================
// formCheck/poseModel — loads Google MediaPipe Pose Landmarker on the device.
// ----------------------------------------------------------------------------
// Everything is served from our own origin (the CSP allows no third-party
// scripts, and the camera frames must never leave the phone): the WASM engine
// is bundled from @mediapipe/tasks-vision (Apache-2.0) through Vite `?url`
// imports, and the "lite" pose model (float16 v1, ~5.8 MB,
// sha256 59929e1d…574a — the one IronM ships) lives in public/pose/. All of it
// is fetched only when the trainee first opens the camera, then cached by the
// service worker.
// ============================================================================

import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url';
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url';
import type { Landmark } from './geometry';
import type { Point3 } from './jointCounter';

// Versioned file name: the service worker caches it for 90 days, so a new
// model must get a new name rather than replace this one.
export const POSE_MODEL_URL = '/pose/pose_landmarker_lite_f16_v1.task';
/** First-load download, shown on the camera button (engine + model). */
export const POSE_DOWNLOAD_MB = 20;

export interface PoseModel {
  detect(frame: HTMLVideoElement, timestampMs: number): readonly Landmark[] | null;
  /** The 3D "world" skeleton (metres) of the last detect() — null when nobody was found. */
  readonly world: readonly Point3[] | null;
  readonly onCpu: boolean;
}

let loading: Promise<PoseModel> | null = null;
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

async function create(delegate: 'GPU' | 'CPU'): Promise<PoseLandmarker> {
  const { PoseLandmarker: Landmarker } = await import('@mediapipe/tasks-vision');
  return Landmarker.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath },
    {
      baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
      ...POSE_CONFIDENCE_THRESHOLDS,
    }
  );
}

/**
 * Load once per app session. Tries the GPU first and falls back to the CPU —
 * at load time, and again if the GPU path throws on a frame (some Android
 * WebViews advertise WebGL they cannot run).
 */
export function loadPoseModel(): Promise<PoseModel> {
  if (!loading) {
    loading = (async () => {
      let lm: PoseLandmarker;
      let onCpu = false;
      try {
        lm = await create('GPU');
      } catch {
        lm = await create('CPU');
        onCpu = true;
      }
      let swapping: Promise<void> | null = null;
      let broken = false;
      let world: readonly Point3[] | null = null;
      const model: PoseModel = {
        get onCpu() {
          return onCpu;
        },
        get world() {
          return world;
        },
        detect(frame, timestampMs) {
          world = null;
          if (broken) throw new Error('pose model unavailable');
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
              loading = null; // next open starts a fresh detector
              throw err;
            }
            onCpu = true;
            swapping = create('CPU')
              .then((cpu) => {
                lm.close();
                lm = cpu;
              })
              .catch(() => {
                // Neither GPU nor CPU works on this device: report it instead of
                // returning "nobody in frame" forever. The next open retries.
                broken = true;
                loading = null;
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
      loading = null; // let the next tap retry (e.g. it was offline)
      throw err;
    });
  }
  return loading;
}
