import { beforeEach, describe, expect, it, vi } from 'vitest';

const createFromOptions = vi.hoisted(() => vi.fn());

vi.mock('@mediapipe/tasks-vision', () => ({
  PoseLandmarker: {
    createFromOptions,
  },
}));

describe('poseModel quality tiers, caching, and offline fallback', () => {
  beforeEach(() => {
    vi.resetModules();
    createFromOptions.mockReset();
  });

  it('loads the accurate full model by default, caches it, and closes it when switching to fast', async () => {
    const closeFull = vi.fn();
    const closeLite = vi.fn();
    createFromOptions
      .mockResolvedValueOnce({ detectForVideo: vi.fn(), close: closeFull })
      .mockResolvedValueOnce({ detectForVideo: vi.fn(), close: closeLite });

    const {
      POSE_DOWNLOAD_MB,
      POSE_DOWNLOAD_MB_BY_QUALITY,
      POSE_MODEL_URL,
      POSE_MODEL_URLS,
      loadPoseModel,
    } = await import('../poseModel');

    expect(POSE_MODEL_URLS.accurate).toBe('/pose/pose_landmarker_full_f16_v1.task');
    expect(POSE_MODEL_URLS.fast).toBe('/pose/pose_landmarker_lite_f16_v1.task');
    expect(POSE_MODEL_URL).toBe(POSE_MODEL_URLS.accurate);
    expect(POSE_DOWNLOAD_MB).toBe(24);
    expect(POSE_DOWNLOAD_MB_BY_QUALITY).toEqual({ accurate: 24, fast: 20 });

    const m1 = await loadPoseModel();
    const m2 = await loadPoseModel('accurate');
    expect(m1).toBe(m2);
    expect(m1.quality).toBe('accurate');
    expect(createFromOptions).toHaveBeenCalledTimes(1);
    expect(createFromOptions).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        baseOptions: expect.objectContaining({
          modelAssetPath: POSE_MODEL_URLS.accurate,
          delegate: 'GPU',
        }),
      })
    );

    const mFast = await loadPoseModel('fast');
    expect(closeFull).toHaveBeenCalledTimes(1);
    expect(mFast.quality).toBe('fast');
    expect(createFromOptions).toHaveBeenCalledTimes(2);
    expect(createFromOptions).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({
        baseOptions: expect.objectContaining({
          modelAssetPath: POSE_MODEL_URLS.fast,
          delegate: 'GPU',
        }),
      })
    );
    expect(closeLite).not.toHaveBeenCalled();
  });

  it('automatically falls back to the fast lite model when accurate fails on both GPU and CPU', async () => {
    const closeLite = vi.fn();
    createFromOptions
      .mockRejectedValueOnce(new Error('full GPU failed'))
      .mockRejectedValueOnce(new Error('full CPU failed'))
      .mockResolvedValueOnce({ detectForVideo: vi.fn(), close: closeLite });

    const { POSE_MODEL_URLS, loadPoseModel } = await import('../poseModel');
    const model = await loadPoseModel('accurate');

    expect(model.quality).toBe('fast');
    expect(model.onCpu).toBe(false);
    expect(createFromOptions).toHaveBeenCalledTimes(3);
    expect(createFromOptions).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      expect.objectContaining({
        baseOptions: expect.objectContaining({
          modelAssetPath: POSE_MODEL_URLS.accurate,
          delegate: 'GPU',
        }),
      })
    );
    expect(createFromOptions).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      expect.objectContaining({
        baseOptions: expect.objectContaining({
          modelAssetPath: POSE_MODEL_URLS.accurate,
          delegate: 'CPU',
        }),
      })
    );
    expect(createFromOptions).toHaveBeenNthCalledWith(
      3,
      expect.anything(),
      expect.objectContaining({
        baseOptions: expect.objectContaining({
          modelAssetPath: POSE_MODEL_URLS.fast,
          delegate: 'GPU',
        }),
      })
    );
  });
});
