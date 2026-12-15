// ============================================================================
// formCheck/recorder — privacy-first, 100% on-device set clip recorder.
// ----------------------------------------------------------------------------
// Composites the live camera `<video>` and skeleton `<canvas>` onto a private
// internal canvas at ~24 fps (capped at 720p with even dimensions for mobile
// H.264 compatibility) and records into an in-memory Blob via MediaRecorder.
// Nothing is ever uploaded or persisted outside the user's explicit download.
// ============================================================================

/** Default recording frame rate: smooth playback at low mobile CPU/memory cost. */
export const RECORD_FPS = 24;
/** Maximum short-side resolution (720p cap). */
export const RECORD_MAX_SHORT_EDGE = 720;
/** Maximum long-side resolution (1280px for 16:9 720p). */
export const RECORD_MAX_LONG_EDGE = 1280;
/** Default bitrate (2.5 Mbps): crisp 720p/24fps while staying small in RAM. */
const DEFAULT_VIDEO_BPS = 2_500_000;
const FALLBACK_WIDTH = 640;
const FALLBACK_HEIGHT = 360;
const TIMESLICE_MS = 250;
/** Safety fallback if a mobile WebView drops MediaRecorder's onstop event. */
const STOP_FALLBACK_MS = 2500;

const MP4_CANDIDATES = ['video/mp4;codecs=avc1.42E01E', 'video/mp4'] as const;
const WEBM_CANDIDATES = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'] as const;

export interface SetRecorderOptions {
  readonly video: HTMLVideoElement;
  readonly overlayCanvas?: HTMLCanvasElement | null;
  /** Mirror both video and overlay horizontally (matches front-camera preview). */
  readonly mirror?: boolean | (() => boolean);
  readonly fps?: number;
  readonly videoBitsPerSecond?: number;
}

export interface RecordedClip {
  readonly blob: Blob;
  readonly url: string;
  readonly mimeType: string;
  readonly durationMs: number;
  /** Trigger a local browser download of this in-memory clip. */
  download(filename?: string): void;
}

export interface SetRecorder {
  readonly isRecording: boolean;
  /** Begin compositing and recording; returns false if unsupported or already active. */
  start(): boolean;
  /** Stop recording and finalize the in-memory clip (or null if empty / not recording). */
  stop(): Promise<RecordedClip | null>;
  /** Stop any active recording and revoke every created object URL. */
  dispose(): void;
}

function isSafariLike(userAgent: string): boolean {
  return /safari/i.test(userAgent) && !/chrome|chromium|crios|android|fxios|edg/i.test(userAgent);
}

/**
 * Pick the best supported MediaRecorder MIME type for the current browser:
 * prefers H.264 MP4 on Safari/iOS and VP9/VP8 WebM on Chrome/Edge/Firefox.
 * Returns `''` if MediaRecorder exists without `isTypeSupported`, or `null` if unsupported.
 */
export function pickSupportedMimeType(userAgent?: string): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  if (typeof MediaRecorder.isTypeSupported !== 'function') return '';
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const ordered = isSafariLike(ua)
    ? [...MP4_CANDIDATES, ...WEBM_CANDIDATES]
    : [...WEBM_CANDIDATES, ...MP4_CANDIDATES];
  for (const mime of ordered) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Some mobile WebViews throw on codec parameter probes; skip cleanly.
    }
  }
  return null;
}

/** True when this browser can composite a canvas stream into a local video recording. */
export function isRecordingSupported(): boolean {
  if (typeof document === 'undefined' || typeof HTMLCanvasElement === 'undefined') return false;
  if (typeof HTMLCanvasElement.prototype.captureStream !== 'function') return false;
  return pickSupportedMimeType() !== null;
}

/** File extension matching a recorded MIME type (`mp4` or `webm`). */
export function fileExtensionForMime(mimeType: string): 'mp4' | 'webm' {
  return mimeType.toLowerCase().includes('mp4') ? 'mp4' : 'webm';
}

/**
 * Compute target recording dimensions capped at 720p (short side <= 720,
 * long side <= 1280) with even pixel widths/heights for H.264 encoders.
 */
export function computeRecordSize(srcW: number, srcH: number): { width: number; height: number } {
  if (!Number.isFinite(srcW) || !Number.isFinite(srcH) || srcW <= 0 || srcH <= 0) {
    return { width: FALLBACK_WIDTH, height: FALLBACK_HEIGHT };
  }
  const shortSide = Math.min(srcW, srcH);
  const longSide = Math.max(srcW, srcH);
  const scale = Math.min(1, RECORD_MAX_SHORT_EDGE / shortSide, RECORD_MAX_LONG_EDGE / longSide);
  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
  return {
    width: even(srcW * scale),
    height: even(srcH * scale),
  };
}

function normalizeFilename(filename: string | undefined, mimeType: string): string {
  const ext = fileExtensionForMime(mimeType);
  const base = (filename ?? '').trim() || `sparkos-form-check.${ext}`;
  return /\.(mp4|webm)$/i.test(base) ? base : `${base}.${ext}`;
}

/**
 * Create a privacy-first local clip recorder that composites the live `<video>`
 * and skeleton `<canvas>` into an in-memory Blob. Call `dispose()` on unmount
 * to stop any active capture and revoke all object URLs.
 */
export function createSetRecorder(opts: SetRecorderOptions): SetRecorder {
  const { video, overlayCanvas = null } = opts;
  const fps = Math.max(1, Math.round(opts.fps ?? RECORD_FPS));
  const videoBitsPerSecond = opts.videoBitsPerSecond ?? DEFAULT_VIDEO_BPS;

  const isMirrored = (): boolean =>
    typeof opts.mirror === 'function' ? opts.mirror() : Boolean(opts.mirror);

  const createdUrls = new Set<string>();
  let recordCanvas: HTMLCanvasElement | null = null;
  let ctx: CanvasRenderingContext2D | null = null;
  let captureStream: MediaStream | null = null;
  let mediaRecorder: MediaRecorder | null = null;
  let chunks: Blob[] = [];
  let timer: ReturnType<typeof setInterval> | null = null;
  let activeMime = '';
  let startedAt = 0;
  let recording = false;
  let disposed = false;
  let pendingStop: Promise<RecordedClip | null> | null = null;
  let cancelPendingStop: (() => void) | null = null;

  const clearTimer = () => {
    if (timer != null) {
      clearInterval(timer);
      timer = null;
    }
  };

  const stopCaptureStream = () => {
    if (!captureStream) return;
    for (const track of captureStream.getTracks()) track.stop();
    captureStream = null;
  };

  const drawFrame = () => {
    if (!recordCanvas || !ctx) return;
    const W = recordCanvas.width;
    const H = recordCanvas.height;
    if (!W || !H) return;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);
    const mirror = isMirrored();
    ctx.save();
    if (mirror) {
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
    }
    if (video.readyState >= 2) {
      try {
        ctx.drawImage(video, 0, 0, W, H);
      } catch {
        // Ignore transient decode errors during camera switches or stream restarts.
      }
    }
    if (overlayCanvas && overlayCanvas.width > 0 && overlayCanvas.height > 0) {
      try {
        ctx.drawImage(overlayCanvas, 0, 0, W, H);
      } catch {
        // Ignore transient canvas errors.
      }
    }
    ctx.restore();
  };

  const triggerDownload = (url: string, mimeType: string, filename?: string) => {
    if (disposed || !createdUrls.has(url) || typeof document === 'undefined') return;
    const a = document.createElement('a');
    a.href = url;
    a.download = normalizeFilename(filename, mimeType);
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return {
    get isRecording() {
      return recording;
    },

    start(): boolean {
      if (disposed || recording || !isRecordingSupported()) return false;
      const mime = pickSupportedMimeType();
      if (mime === null) return false;

      if (!recordCanvas) recordCanvas = document.createElement('canvas');
      const { width, height } = computeRecordSize(video.videoWidth, video.videoHeight);
      recordCanvas.width = width;
      recordCanvas.height = height;
      ctx = recordCanvas.getContext('2d');
      if (!ctx) return false;

      drawFrame();

      let stream: MediaStream;
      try {
        stream = recordCanvas.captureStream(fps);
      } catch {
        return false;
      }

      let rec: MediaRecorder;
      try {
        const recOpts: MediaRecorderOptions = { videoBitsPerSecond };
        if (mime) recOpts.mimeType = mime;
        rec = new MediaRecorder(stream, recOpts);
      } catch {
        // Fallback without explicit codec option if a WebView rejects the probed string.
        try {
          rec = new MediaRecorder(stream);
        } catch {
          for (const track of stream.getTracks()) track.stop();
          return false;
        }
      }

      chunks = [];
      activeMime = rec.mimeType || mime;
      captureStream = stream;
      mediaRecorder = rec;
      rec.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };
      // Handle mid-recording encoder failures so timer and capture tracks never leak.
      rec.onerror = () => {
        recording = false;
        clearTimer();
        stopCaptureStream();
        if (mediaRecorder === rec) mediaRecorder = null;
        chunks = [];
      };

      try {
        rec.start(TIMESLICE_MS);
      } catch {
        stopCaptureStream();
        mediaRecorder = null;
        return false;
      }

      recording = true;
      startedAt = performance.now();
      timer = setInterval(drawFrame, Math.round(1000 / fps));
      return true;
    },

    stop(): Promise<RecordedClip | null> {
      if (pendingStop) return pendingStop;
      if (disposed || !recording || !mediaRecorder) return Promise.resolve(null);

      const rec = mediaRecorder;
      recording = false;
      clearTimer();
      drawFrame();

      const buildClip = (): RecordedClip | null => {
        stopCaptureStream();
        mediaRecorder = null;
        if (disposed) {
          chunks = [];
          return null;
        }
        const mimeType = rec.mimeType || activeMime || 'video/webm';
        const blob = new Blob(chunks, { type: mimeType });
        chunks = [];
        if (blob.size === 0) return null;
        const url = URL.createObjectURL(blob);
        createdUrls.add(url);
        const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
        return {
          blob,
          url,
          mimeType,
          durationMs,
          download(filename?: string) {
            triggerDownload(url, mimeType, filename);
          },
        };
      };

      pendingStop = new Promise<RecordedClip | null>((resolve) => {
        let settled = false;
        let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
        const finish = (clip: RecordedClip | null) => {
          if (settled) return;
          settled = true;
          if (fallbackTimer != null) {
            clearTimeout(fallbackTimer);
            fallbackTimer = null;
          }
          cancelPendingStop = null;
          pendingStop = null;
          resolve(clip);
        };
        cancelPendingStop = () => finish(null);

        if (rec.state === 'inactive') {
          finish(buildClip());
          return;
        }

        fallbackTimer = setTimeout(() => finish(buildClip()), STOP_FALLBACK_MS);
        rec.onstop = () => finish(buildClip());
        rec.onerror = () => {
          stopCaptureStream();
          mediaRecorder = null;
          chunks = [];
          finish(null);
        };
        try {
          rec.stop();
        } catch {
          finish(buildClip());
        }
      });

      return pendingStop;
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      recording = false;
      clearTimer();
      cancelPendingStop?.();
      if (mediaRecorder) {
        mediaRecorder.onstop = null;
        mediaRecorder.onerror = null;
        mediaRecorder.ondataavailable = null;
        if (mediaRecorder.state !== 'inactive') {
          try {
            mediaRecorder.stop();
          } catch {
            // Ignore stop errors during teardown.
          }
        }
        mediaRecorder = null;
      }
      stopCaptureStream();
      chunks = [];
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
      createdUrls.clear();
      if (recordCanvas) {
        recordCanvas.width = 0;
        recordCanvas.height = 0;
        recordCanvas = null;
      }
      ctx = null;
    },
  };
}
