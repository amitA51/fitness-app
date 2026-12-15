import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RECORD_FPS,
  computeRecordSize,
  createSetRecorder,
  fileExtensionForMime,
  isRecordingSupported,
  pickSupportedMimeType,
} from '../recorder';

interface FakeCtx {
  fillStyle: string;
  fillRect: ReturnType<typeof vi.fn>;
  save: ReturnType<typeof vi.fn>;
  restore: ReturnType<typeof vi.fn>;
  translate: ReturnType<typeof vi.fn>;
  scale: ReturnType<typeof vi.fn>;
  drawImage: ReturnType<typeof vi.fn>;
}

function makeFakeCtx(): FakeCtx {
  return {
    fillStyle: '',
    fillRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    drawImage: vi.fn(),
  };
}

class FakeMediaRecorder {
  static supported: Set<string> = new Set();
  static instances: FakeMediaRecorder[] = [];

  static isTypeSupported(mime: string): boolean {
    return FakeMediaRecorder.supported.has(mime);
  }

  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  mimeType: string;
  ondataavailable: ((ev: BlobEvent) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  readonly stream: MediaStream;
  readonly options?: MediaRecorderOptions;

  constructor(stream: MediaStream, options?: MediaRecorderOptions) {
    this.stream = stream;
    this.options = options;
    this.mimeType = options?.mimeType ?? 'video/webm';
    FakeMediaRecorder.instances.push(this);
  }

  start(_timeslice?: number): void {
    this.state = 'recording';
  }

  stop(): void {
    this.state = 'inactive';
    const chunk = new Blob(['frame-bytes'], { type: this.mimeType });
    this.ondataavailable?.({ data: chunk } as BlobEvent);
    this.onstop?.();
  }
}

describe('recorder helpers', () => {
  const origMediaRecorder = globalThis.MediaRecorder;

  beforeEach(() => {
    FakeMediaRecorder.instances = [];
    FakeMediaRecorder.supported = new Set();
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (origMediaRecorder) globalThis.MediaRecorder = origMediaRecorder;
    vi.restoreAllMocks();
  });

  it('prefers MP4/H.264 on Safari/iOS and WebM/VP9 on Chrome/Firefox', () => {
    FakeMediaRecorder.supported = new Set([
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4',
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ]);
    const safariUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    const chromeUa =
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';

    expect(pickSupportedMimeType(safariUa)).toBe('video/mp4;codecs=avc1.42E01E');
    expect(pickSupportedMimeType(chromeUa)).toBe('video/webm;codecs=vp9');
  });

  it('falls back gracefully when preferred codecs are unsupported', () => {
    FakeMediaRecorder.supported = new Set(['video/webm;codecs=vp8']);
    expect(pickSupportedMimeType('Chrome/120')).toBe('video/webm;codecs=vp8');

    FakeMediaRecorder.supported = new Set(['video/mp4']);
    expect(pickSupportedMimeType('Chrome/120')).toBe('video/mp4');

    FakeMediaRecorder.supported = new Set();
    expect(pickSupportedMimeType('Chrome/120')).toBeNull();
  });

  it('caps recording dimensions at 720p with even pixel sizes', () => {
    expect(computeRecordSize(1920, 1080)).toEqual({ width: 1280, height: 720 });
    expect(computeRecordSize(1080, 1920)).toEqual({ width: 720, height: 1280 });
    expect(computeRecordSize(960, 540)).toEqual({ width: 960, height: 540 });
    expect(computeRecordSize(1001, 1001)).toEqual({ width: 720, height: 720 });
    expect(computeRecordSize(0, 0)).toEqual({ width: 640, height: 360 });
  });

  it('maps MIME types to clean file extensions', () => {
    expect(fileExtensionForMime('video/mp4;codecs=avc1.42E01E')).toBe('mp4');
    expect(fileExtensionForMime('video/webm;codecs=vp9')).toBe('webm');
  });
});

describe('createSetRecorder', () => {
  let fakeCtx: FakeCtx;
  let stopTrack: ReturnType<typeof vi.fn<[], void>>;
  let captureStreamSpy: ReturnType<
    typeof vi.fn<[number?], { getTracks: () => { stop: () => void }[] }>
  >;
  let createObjectUrlSpy: ReturnType<typeof vi.fn<[Blob], string>>;
  let revokeObjectUrlSpy: ReturnType<typeof vi.fn<[string], void>>;
  let origCaptureStream: HTMLCanvasElement['captureStream'] | undefined;
  let origGetContext: HTMLCanvasElement['getContext'];

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance'],
    });
    FakeMediaRecorder.instances = [];
    FakeMediaRecorder.supported = new Set(['video/webm;codecs=vp9', 'video/mp4']);
    vi.stubGlobal('MediaRecorder', FakeMediaRecorder);

    fakeCtx = makeFakeCtx();
    stopTrack = vi.fn<[], void>();
    captureStreamSpy = vi.fn<[number?], { getTracks: () => { stop: () => void }[] }>(() => ({
      getTracks: () => [{ stop: stopTrack }],
    }));
    origCaptureStream = HTMLCanvasElement.prototype.captureStream;
    HTMLCanvasElement.prototype.captureStream =
      captureStreamSpy as unknown as HTMLCanvasElement['captureStream'];
    origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = vi.fn(
      () => fakeCtx
    ) as unknown as HTMLCanvasElement['getContext'];

    createObjectUrlSpy = vi.fn<[Blob], string>(() => 'blob:local-clip-1');
    revokeObjectUrlSpy = vi.fn<[string], void>();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: createObjectUrlSpy,
      revokeObjectURL: revokeObjectUrlSpy,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    if (origCaptureStream) HTMLCanvasElement.prototype.captureStream = origCaptureStream;
    else {
      Object.defineProperty(HTMLCanvasElement.prototype, 'captureStream', {
        configurable: true,
        writable: true,
        value: undefined,
      });
    }
    HTMLCanvasElement.prototype.getContext = origGetContext;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reports feature support accurately when captureStream and MediaRecorder exist', () => {
    expect(isRecordingSupported()).toBe(true);
    FakeMediaRecorder.supported = new Set();
    expect(isRecordingSupported()).toBe(false);
  });

  it('composites video + overlay canvas at ~24fps with mirroring, produces a local clip, and revokes URL on dispose', async () => {
    const video = {
      readyState: 4,
      videoWidth: 1920,
      videoHeight: 1080,
    } as unknown as HTMLVideoElement;
    const overlayCanvas = { width: 1920, height: 1080 } as unknown as HTMLCanvasElement;

    const recorder = createSetRecorder({ video, overlayCanvas, mirror: true });
    expect(recorder.isRecording).toBe(false);
    expect(recorder.start()).toBe(true);
    expect(recorder.isRecording).toBe(true);
    expect(captureStreamSpy).toHaveBeenCalledWith(RECORD_FPS);

    // First frame composited immediately with horizontal mirror + both layers.
    expect(fakeCtx.scale).toHaveBeenCalledWith(-1, 1);
    expect(fakeCtx.drawImage).toHaveBeenCalledWith(video, 0, 0, 1280, 720);
    expect(fakeCtx.drawImage).toHaveBeenCalledWith(overlayCanvas, 0, 0, 1280, 720);

    // Advance ~500 ms (~12 interval ticks at 24fps).
    vi.advanceTimersByTime(500);
    expect(fakeCtx.drawImage.mock.calls.length).toBeGreaterThanOrEqual(20);

    const clip = await recorder.stop();
    expect(recorder.isRecording).toBe(false);
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(clip).not.toBeNull();
    expect(clip?.url).toBe('blob:local-clip-1');
    expect(clip?.blob.size).toBeGreaterThan(0);
    expect(clip?.mimeType).toBe('video/webm;codecs=vp9');
    expect(clip?.durationMs).toBeGreaterThanOrEqual(450);

    // Local download attaches the matching file extension.
    const createdLinks: HTMLAnchorElement[] = [];
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = origCreateElement(tag);
      if (tag === 'a') createdLinks.push(el as HTMLAnchorElement);
      return el;
    }) as typeof document.createElement);
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    clip?.download('squat-set-1');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(createdLinks[0]?.download).toBe('squat-set-1.webm');
    clip?.download('custom-name.webm');
    expect(createdLinks[1]?.download).toBe('custom-name.webm');

    // Disposing revokes all created object URLs cleanly.
    recorder.dispose();
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:local-clip-1');
    // Calling download after dispose is a safe no-op.
    clip?.download('after-dispose');
    expect(clickSpy).toHaveBeenCalledTimes(2);
  });

  it('supports a dynamic mirror getter when camera flips between sets', async () => {
    const video = {
      readyState: 4,
      videoWidth: 960,
      videoHeight: 540,
    } as unknown as HTMLVideoElement;
    let mirrored = false;
    const recorder = createSetRecorder({ video, mirror: () => mirrored });
    expect(recorder.start()).toBe(true);
    expect(fakeCtx.scale).not.toHaveBeenCalled();
    mirrored = true;
    vi.advanceTimersByTime(50);
    expect(fakeCtx.scale).toHaveBeenCalledWith(-1, 1);
    await recorder.stop();
    recorder.dispose();
  });

  it('returns null if stop() is called when not recording or after dispose()', async () => {
    const video = {
      readyState: 4,
      videoWidth: 960,
      videoHeight: 540,
    } as unknown as HTMLVideoElement;
    const recorder = createSetRecorder({ video });
    expect(await recorder.stop()).toBeNull();
    recorder.dispose();
    expect(recorder.start()).toBe(false);
    expect(await recorder.stop()).toBeNull();
  });

  it('disposes cleanly mid-recording without throwing or leaking tracks', () => {
    const video = {
      readyState: 4,
      videoWidth: 960,
      videoHeight: 540,
    } as unknown as HTMLVideoElement;
    const recorder = createSetRecorder({ video });
    expect(recorder.start()).toBe(true);
    recorder.dispose();
    expect(recorder.isRecording).toBe(false);
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).not.toHaveBeenCalled();
  });

  it('cleans up timer and capture stream immediately if MediaRecorder emits an error mid-recording', () => {
    const video = {
      readyState: 4,
      videoWidth: 960,
      videoHeight: 540,
    } as unknown as HTMLVideoElement;
    const recorder = createSetRecorder({ video });
    expect(recorder.start()).toBe(true);
    const active = FakeMediaRecorder.instances[0];
    expect(active?.onerror).toBeTypeOf('function');
    active?.onerror?.(new Event('error'));
    expect(recorder.isRecording).toBe(false);
    expect(stopTrack).toHaveBeenCalledTimes(1);
    const drawsAfterError = fakeCtx.drawImage.mock.calls.length;
    vi.advanceTimersByTime(300);
    expect(fakeCtx.drawImage.mock.calls.length).toBe(drawsAfterError);
    recorder.dispose();
  });

  it('resolves pending stop() with null if dispose() is called before onstop fires', async () => {
    const video = {
      readyState: 4,
      videoWidth: 960,
      videoHeight: 540,
    } as unknown as HTMLVideoElement;
    const recorder = createSetRecorder({ video });
    expect(recorder.start()).toBe(true);
    const active = FakeMediaRecorder.instances[0]!;
    // Simulate a WebView where stop() delays onstop asynchronously.
    active.stop = () => {
      active.state = 'inactive';
    };
    const pending = recorder.stop();
    recorder.dispose();
    expect(await pending).toBeNull();
  });
});
