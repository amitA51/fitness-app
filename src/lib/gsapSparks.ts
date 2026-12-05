// ============================================================================
// gsapSparks - shared particle-burst factory (zero-dependency ballistic rAF).
// ----------------------------------------------------------------------------
// One source of truth for every celebratory particle effect: PR confetti,
// set-complete sparks, workout-complete puff. Creates lightweight DOM nodes,
// animates them with gravity/velocity in a single rAF loop, and removes them
// on complete. Returns a `{ kill() }` handle so callers can cancel on unmount.
//
// RTL: the default burst is radially symmetric (angle 0-360) OR a vertically
// symmetric fan (centered on 270 = straight up), so NO horizontal mirroring is
// needed. Only add a left/right bias if you mirror it yourself for dir.
//
// Reduced motion: callers MUST guard (this factory always animates if called).
// ============================================================================

/** Default celebratory palette (mirrors PRCelebration's existing colors). */
export const SPARK_COLORS = ['#E8B82D', '#F5F1EB', '#35B392', '#7E7D78', '#EAE4DA'];

export interface SparkBurstOptions {
  /** Number of particles. Keep <= 60 for 60fps on mid-range phones. */
  count?: number;
  /** Color palette to cycle through. */
  colors?: string[];
  /** Burst origin X within the container, px from left. Default: center. */
  originX?: number;
  /** Burst origin Y within the container, px from top. Default: center. */
  originY?: number;
  /** Min launch velocity (px/s). */
  minVelocity?: number;
  /** Max launch velocity (px/s). */
  maxVelocity?: number;
  /** Gravity (px/s^2). Positive = downward. */
  gravity?: number;
  /** Min launch angle in degrees (0 = right, 90 = down, 270 = up). */
  angleMin?: number;
  /** Max launch angle in degrees. */
  angleMax?: number;
  /** Min particle size (px). */
  sizeMin?: number;
  /** Max particle size (px). */
  sizeMax?: number;
  /** Tween duration (s). */
  duration?: number;
  /** Mix circles and squares. Default true. */
  mixedShapes?: boolean;
  /** Called when the whole burst finishes (after nodes removed). */
  onComplete?: () => void;
}

export interface SparkBurstHandle {
  kill: () => void;
}

const randomBetween = (min: number, max: number): number => min + Math.random() * (max - min);

/**
 * Fire a particle burst inside `container`. The container should be
 * position:relative (or absolute) and ideally overflow:visible so particles
 * can travel outside its box. Particles are absolutely positioned at the
 * origin and removed when the animation completes.
 */
export function fireSparks(
  container: HTMLElement | null,
  options: SparkBurstOptions = {}
): SparkBurstHandle | null {
  if (!container) return null;

  const {
    count = 24,
    colors = SPARK_COLORS,
    originX = container.clientWidth / 2,
    originY = container.clientHeight / 2,
    minVelocity = 300,
    maxVelocity = 600,
    gravity = 800,
    angleMin = 0,
    angleMax = 360,
    sizeMin = 6,
    sizeMax = 12,
    duration = 1.3,
    mixedShapes = true,
    onComplete,
  } = options;

  interface Particle {
    el: HTMLSpanElement;
    vx: number;
    vy: number;
    rotTotal: number;
    delayMs: number;
  }

  const centerIdx = (count - 1) / 2;
  const particles: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const el = document.createElement('span');
    const size = Math.round(randomBetween(sizeMin, sizeMax));
    const isCircle = mixedShapes ? i % 2 === 0 : true;
    el.style.cssText = `position:absolute;left:${originX}px;top:${originY}px;width:${size}px;height:${size}px;background:${colors[i % colors.length]};border-radius:${isCircle ? '50%' : '2px'};pointer-events:none;will-change:transform,opacity;z-index:50;`;
    container.appendChild(el);

    const speed = randomBetween(minVelocity, maxVelocity);
    const angleRad = (randomBetween(angleMin, angleMax) * Math.PI) / 180;
    particles.push({
      el,
      vx: Math.cos(angleRad) * speed,
      vy: Math.sin(angleRad) * speed,
      rotTotal: randomBetween(-720, 720),
      delayMs: Math.abs(i - centerIdx) * 10,
    });
  }

  const durationMs = Math.max(1, duration * 1000);
  const startTime = performance.now();
  let frameId: number | null = null;
  let killed = false;

  const cleanup = () => {
    for (const p of particles) p.el.remove();
  };

  const tick = (now: number) => {
    if (killed) return;
    const elapsedTotal = now - startTime;
    let allDone = true;

    for (const p of particles) {
      const localMs = elapsedTotal - p.delayMs;
      if (localMs < 0) {
        allDone = false;
        continue;
      }
      const progress = Math.min(1, localMs / durationMs);
      const tSec = (progress * durationMs) / 1000;
      const dx = p.vx * tSec;
      const dy = p.vy * tSec + 0.5 * gravity * tSec * tSec;
      const rot = p.rotTotal * progress;
      p.el.style.transform = `translate3d(${dx}px, ${dy}px, 0) rotate(${rot}deg)`;
      p.el.style.opacity = String(1 - progress);
      if (progress < 1) allDone = false;
    }

    if (allDone) {
      frameId = null;
      cleanup();
      onComplete?.();
      return;
    }
    frameId = requestAnimationFrame(tick);
  };

  frameId = requestAnimationFrame(tick);

  return {
    kill: () => {
      if (killed) return;
      killed = true;
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
        frameId = null;
      }
      cleanup();
    },
  };
}
