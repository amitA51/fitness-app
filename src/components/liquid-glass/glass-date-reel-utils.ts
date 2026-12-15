// @ts-nocheck
// Non-component helpers, constants, and physics engine extracted from glass-date-reel.tsx
// so Fast Refresh / react-doctor only-export-components stays clean.
// MIT — https://github.com/bilalgursen/liquid-glass

import type { DateInputSegmentData } from '@ui-sdk/react/date-input'

import { stepSpring, type Spring } from './engine'

export type GlassDateReelMode = 'datetime' | 'date' | 'time'

export const DATE_REEL = {
  row: 36,
  angle: (20 * Math.PI) / 180,
  radius: 3.36,
  depth: 4,
  fade: 1.5,
  drag: 42,
  friction: 3,
  spring: { omega: 17.5, zeta: 1.04 },
  set: { omega: 12.75, zeta: 1.04 },
  stretch: { limit: 3, resistance: 0.5 },
  wheel: 60,
  wheelSpring: { omega: 52.5, zeta: 1.18 },
  stagger: 0.07,
  intro: 6,
  reveal: { duration: 0.36, ease: 'cubic-bezier(.22,1,.36,1)', turn: 0.12 },
}

// Rows drawn on each side of the band: past 4, a row has turned away (its angle passes 90°).
export const SIDE = 5
export const NODES = SIDE * 2 + 1
export const SLOT_IDS = Array.from({ length: NODES }, (_, idx) => `reel-slot-${idx}`)

/** Calls `change` whenever the page's language (`<html lang>`) changes. */
export const onPageLang = (change: () => void) => {
  const watch = new MutationObserver(change)
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] })
  return () => watch.disconnect()
}

/** The fade of a reel on its way in, after the reels before it. */
export const fade = (order: number) => `opacity ${DATE_REEL.reveal.duration}s ${DATE_REEL.reveal.ease} ${order * DATE_REEL.stagger}s`
export const mod = (a: number, n: number) => ((a % n) + n) % n
export const pad2 = (v: number) => String(v).padStart(2, '0')
export const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate()

export type SegmentType = DateInputSegmentData['type']

/** What a reel shows: its entries (min + i × step, i < count), whether it goes round, and their names. */
export type Spec = {
  type: SegmentType
  min: number
  count: number
  step: number
  cyclic: boolean
  label: (value: number) => string
}

export type Reel = {
  spec: Spec
  pos: number
  target: number
  value: number | null
  motion: 'rest' | 'drag' | 'glide' | 'spring' | 'wheel'
  spring: Spring
  pace: { omega: number; zeta: number }
  rate: number
  wait: number
  commit: boolean
  wheelTarget: number
  wheelIdle: number
  drag: { y0: number; pos0: number; samples: { t: number; y: number }[]; moved: number; pointer: number } | null
  el: HTMLElement | null
  drum: HTMLElement[]
  lens: HTMLElement[]
  shown: string[]
}

export const index = (spec: Spec, value: number) => Math.round((value - spec.min) / spec.step)
export const valueAt = (spec: Spec, i: number) => spec.min + (spec.cyclic ? mod(i, spec.count) : Math.max(0, Math.min(spec.count - 1, i))) * spec.step

/** The ISO value for these segments with one of them changed (empty ones take now). */
export function compose(segments: DateInputSegmentData[], mode: GlassDateReelMode, change: Partial<Record<SegmentType, number>>) {
  const now = new Date()
  const f: Partial<Record<SegmentType, number>> = {}
  for (const s of segments) if (s.editable) f[s.type] = change[s.type] ?? s.value ?? undefined
  const has = (t: SegmentType) => segments.some((s) => s.type === t)
  const twelve = has('dayPeriod')
  const hour24 = !has('hour')
    ? 0
    : twelve
      ? ((f.hour ?? (now.getHours() % 12 || 12)) % 12) + ((f.dayPeriod ?? (now.getHours() >= 12 ? 1 : 0)) === 1 ? 12 : 0)
      : (f.hour ?? now.getHours())
  let time = `${pad2(hour24)}:${pad2(f.minute ?? 0)}`
  if (has('second')) time += `:${pad2(f.second ?? 0)}`
  if (mode === 'time') return time
  const year = f.year ?? now.getFullYear()
  const month = f.month ?? now.getMonth() + 1
  const day = Math.min(f.day ?? now.getDate(), daysIn(year, month))
  const date = `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`
  return mode === 'date' ? date : `${date}T${time}`
}

/** Now, as the value of this mode, on the minute step. */
export function nowValue(mode: GlassDateReelMode, step: number) {
  const d = new Date()
  d.setMinutes(Math.round(d.getMinutes() / step) * step, 0, 0)
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
  const date = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
  return mode === 'time' ? time : mode === 'date' ? date : `${date}T${time}`
}

const HIDDEN_TRANSFORM = 'translate3d(0px, 0px, 0px) scale(0.95, 0.95)'

/** All the reels of one picker, and the one loop that turns them. */
export class Reels {
  reels = new Map<SegmentType, Reel>()
  raf = 0
  last = 0
  reduced = false
  commit: (type: SegmentType, value: number) => void = () => {}
  /** When a key last went down in a reel: a value that changes just after it is the key's. */
  keyAt = -Infinity

  wake() {
    if (this.raf || typeof window === 'undefined') return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.frame)
  }

  stop() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  frame = (now: number) => {
    this.raf = 0
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000))
    this.last = now
    let moving = false
    for (const reel of this.reels.values()) {
      if (this.step(reel, dt)) moving = true
      this.draw(reel)
    }
    if (moving) this.wake()
  }

  /** Sends a reel to an entry on the spring, from where it is and as fast as it goes. */
  settle(reel: Reel, target: number, { commit = false, wait = 0, pace = DATE_REEL.spring } = {}) {
    reel.target = target
    reel.pace = pace
    reel.commit = commit
    reel.wait = wait
    reel.motion = 'spring'
    reel.spring.x = reel.pos
    if (this.reduced) reel.wait = 0
    this.wake()
  }

  /** The entry a reel would land on from where it is, going `delta` entries on (clamped when it ends). */
  land(reel: Reel, at: number) {
    const i = Math.round(at)
    const { spec } = reel
    return spec.cyclic ? i : Math.max(0, Math.min(spec.count - 1, i))
  }

  step(reel: Reel, dt: number): boolean {
    if (reel.motion === 'rest' || reel.motion === 'drag') return false
    if (reel.wait > 0) {
      reel.wait -= dt
      return true
    }
    if (this.reduced) {
      reel.pos = reel.target
      return this.rest(reel)
    }
    if (reel.motion === 'glide') {
      const left = (reel.target - reel.pos) * Math.exp(-reel.rate * dt)
      reel.pos = reel.target - left
      reel.spring.v = reel.rate * left
      if (Math.abs(left) < 0.002) {
        reel.pos = reel.target
        return this.rest(reel)
      }
      return true
    }
    if (reel.motion === 'wheel') {
      reel.wheelIdle += dt
      if (reel.wheelIdle > 0.15) reel.wheelTarget = this.land(reel, reel.wheelTarget)
      const moving = stepSpring(reel.spring, reel.wheelTarget, DATE_REEL.wheelSpring, dt)
      reel.pos = reel.spring.x
      if (!moving && reel.wheelIdle > 0.15) {
        reel.target = reel.wheelTarget
        return this.rest(reel)
      }
      return true
    }
    const moving = stepSpring(reel.spring, reel.target, reel.pace, dt)
    reel.pos = reel.spring.x
    return moving || !this.rest(reel)
  }

  /** The reel has landed: keep its position small, and hand UI SDK the entry if the user turned it there. */
  rest(reel: Reel) {
    const { spec } = reel
    reel.motion = 'rest'
    reel.spring.v = 0
    if (spec.cyclic) {
      const wrapped = mod(reel.target, spec.count)
      reel.pos += wrapped - reel.target
      reel.target = wrapped
    }
    reel.spring.x = reel.pos
    if (reel.commit) {
      reel.commit = false
      const value = valueAt(spec, reel.target)
      if (value !== reel.value) {
        reel.value = value
        this.commit(spec.type, value)
      }
    }
    return false
  }

  /** Lays the reel's rows on the drum: up and down a circle, narrowed by perspective, faded as they turn away. */
  draw(reel: Reel) {
    const { row, angle, radius, depth, fade: fadeExp } = DATE_REEL
    const { spec } = reel
    const R = radius * row
    const D = depth * R
    const base = Math.round(reel.pos)
    for (let k = -SIDE; k <= SIDE; k++) {
      const i = base + k
      const slot = mod(i, NODES)
      const off = i - reel.pos
      const theta = off * angle
      const inside = spec.cyclic || (i >= 0 && i < spec.count)
      const text = inside ? spec.label(valueAt(spec, i)) : ''
      const visible = Math.abs(theta) < Math.PI / 2 - 1e-3
      const cos = Math.cos(theta)
      const p = D / (D + R * (1 - cos))
      const transform = visible
        ? `translate3d(0px, ${(R * Math.sin(theta)).toFixed(2)}px, 0px) scale(${p.toFixed(4)}, ${(p * cos).toFixed(4)})`
        : HIDDEN_TRANSFORM
      const drumOpacity = visible ? Math.pow(cos, fadeExp).toFixed(3) : '0'
      const lensOpacity = visible ? '1' : '0'
      const visibility = visible ? 'visible' : 'hidden'

      const drumNode = reel.drum[slot]
      if (drumNode) {
        if (reel.shown[slot] !== text) {
          drumNode.textContent = text
          reel.shown[slot] = text
        }
        drumNode.style.setProperty('transform', transform)
        drumNode.style.setProperty('opacity', drumOpacity)
        drumNode.style.setProperty('visibility', visibility)
      }
      const lensNode = reel.lens[slot]
      if (lensNode) {
        if (reel.shown[slot + NODES] !== text) {
          lensNode.textContent = text
          reel.shown[slot + NODES] = text
        }
        lensNode.style.setProperty('transform', transform)
        lensNode.style.setProperty('opacity', lensOpacity)
        lensNode.style.setProperty('visibility', visibility)
      }
    }
  }
}

const monthFormatters = new Map<string, Intl.DateTimeFormat>()
const dayPeriodFormatters = new Map<string, Intl.DateTimeFormat>()

function getMonthFormatter(locale: string | undefined): Intl.DateTimeFormat {
  const key = locale ?? '__default__'
  let fmt = monthFormatters.get(key)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' })
    monthFormatters.set(key, fmt)
  }
  return fmt
}

function getDayPeriodFormatter(locale: string | undefined): Intl.DateTimeFormat {
  const key = locale ?? '__default__'
  let fmt = dayPeriodFormatters.get(key)
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, { hour: 'numeric', hour12: true, timeZone: 'UTC' })
    dayPeriodFormatters.set(key, fmt)
  }
  return fmt
}

/** The names of a type's entries in this locale. */
export function specOf(
  type: SegmentType,
  segMin: number,
  segMax: number,
  locale: string | undefined,
  step: number,
  minYear: number,
  maxYear: number,
): Spec {
  if (type === 'month') {
    const fmt = getMonthFormatter(locale)
    const names = Array.from({ length: 12 }, (_, m) => fmt.format(Date.UTC(2001, m, 1)))
    return { type, min: 1, count: 12, step: 1, cyclic: true, label: (v) => names[v - 1] ?? '' }
  }
  if (type === 'year') {
    return { type, min: minYear, count: maxYear - minYear + 1, step: 1, cyclic: false, label: String }
  }
  if (type === 'dayPeriod') {
    const fmt = getDayPeriodFormatter(locale)
    const name = (h: number) =>
      fmt.formatToParts(Date.UTC(2001, 0, 1, h)).find((p) => p.type === 'dayPeriod')?.value ?? (h < 12 ? 'AM' : 'PM')
    const names = [name(9), name(21)]
    return { type, min: 0, count: 2, step: 1, cyclic: false, label: (v) => names[v] ?? '' }
  }
  const s = type === 'minute' ? step : 1
  const twoDigits = type === 'minute' || type === 'second' || (type === 'hour' && segMin === 0)
  return {
    type,
    min: segMin,
    count: Math.floor((segMax - segMin) / s) + 1,
    step: s,
    cyclic: true,
    label: (v) => (twoDigits ? pad2(v) : String(v)),
  }
}

/** The segments as the reels last saw them (for composing a value from a key the reel took over). */
export function reelSegments(reels: Reels): DateInputSegmentData[] {
  return Array.from(reels.reels.values()).map(
    (r) =>
      ({
        type: r.spec.type,
        value: r.value,
        editable: true,
        key: r.spec.type,
        text: '',
        min: r.spec.min,
        max: r.spec.min + (r.spec.count - 1) * r.spec.step,
        empty: r.value === null,
        label: '',
      }) as DateInputSegmentData,
  )
}
