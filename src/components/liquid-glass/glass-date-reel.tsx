// @ts-nocheck
'use client'

// GlassDateReel — a date and time picker of wheels that turn through one band across them.
//
//        Sep   24   2026    8   55   AM
//      ( Oct   25   2027    9   00   PM )      ← the band: one quiet fill across every reel
//        Nov   26   2028   10   05
//
//   <GlassDateReel aria-label="Send at" defaultValue="2026-12-10T09:00" />
//   <GlassDateReel mode="date" min="2026-01-01" max="2027-12-31" />
//   <GlassDateReel mode="time" minuteStep={5} hourCycle={24} />
//
// Every reel is a segment of UI SDK's Date Input (Time Input with `mode="time"`): the segment's
// own input lies over its reel, so the keyboard, typing, the form, the Field it is in and the ARIA
// (a group of spinbuttons) are UI SDK's, and the reels are drawn over them. The value is UI SDK's:
// an ISO string ("2026-12-10T09:00", "2026-12-10" or "09:00"), and `onValueChange` runs once a reel
// has come to rest. Flick a reel and it glides on and lands on an entry; drag it past its first or
// last entry and it stretches and comes back; a tap above or below the band turns that entry in;
// the wheel turns it too. The month, the day, the hour and the minute go round; the year and AM/PM
// end. Needs @ui-sdk/core and @ui-sdk/react. COPY VERBATIM. MIT.
//
// The band is not glass: a flat fill, no engine, no picture of the page. Above it, a sharp copy of
// the reels shows what the band holds.
//
// The motion was measured frame by frame on Arc UI's Date reel (uiarc.dev/components/date-reel):
// its drum (20° a row, a radius of 3.36 rows, a perspective four radii away, opacity cos^1.5), its
// drag (one row per row of arc under the finger), its flick (friction of e^-3t that lands on an
// entry), its settle (a spring of ω 17.5, ζ 1.04), its stretch (`rubberBand`, 3 rows, 0.5) and its
// way in (each reel 70 ms after the last). Only what a recording of its page shows was taken; the
// code is the kit's own (DATE_REEL).

import { DateInput, DateInputSegment, createDateInputController, type DateInputSegmentData } from '@ui-sdk/react/date-input'
import { TimeInput, TimeInputSegment, createTimeInputController } from '@ui-sdk/react/time-input'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type CSSProperties, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react'

import { rubberBand } from './engine'
import {
  DATE_REEL,
  Reels,
  SLOT_IDS,
  compose,
  fade,
  index,
  mod,
  nowValue,
  onPageLang,
  reelSegments,
  specOf,
  valueAt,
  type GlassDateReelMode,
} from './glass-date-reel-utils'

export type { GlassDateReelMode }

type DateInputProps = ComponentProps<typeof DateInput>

export type GlassDateReelProps = {
  /** Which reels: date and time (default), the date alone, or the time alone. */
  mode?: GlassDateReelMode
  /** The value, as UI SDK's Date Input takes it: `"2026-12-10T09:00"`, `"2026-12-10"` or `"09:00"`. Pass it to control the picker. */
  value?: string | null
  /** The value it starts with when uncontrolled. Left out, the reels start at now. */
  defaultValue?: string | null
  /** Runs once a reel has come to rest on a new entry, and on every change from the keyboard. */
  onValueChange?: DateInputProps['onValueChange']
  /** The earliest value (ISO). Also where the year reel begins (default: 100 years back). */
  min?: string
  /** The latest value (ISO). Also where the year reel ends (default: 20 years ahead). */
  max?: string
  /** A 12 or 24 hour clock. Defaults to the locale's. */
  hourCycle?: 12 | 24
  /** The language for the reels' order, month names and AM/PM. Defaults to the page's. */
  locale?: string
  /** Dates that can't be chosen (UI SDK's matchers). Date modes only. */
  unavailable?: DateInputProps['unavailable']
  /** Minutes between two entries of the minute reel: 1 (default), 5, 10, 15 or 30. */
  minuteStep?: 1 | 5 | 10 | 15 | 30
  /** The reels turn in, one after another, the first time the picker is seen. Default `true`. */
  intro?: boolean
  disabled?: boolean
  readOnly?: boolean
  required?: boolean
  /** Submits the ISO value under this name. */
  name?: string
  form?: string
  /** UI SDK's controller (`createDateInputController()`, or `createTimeInputController()` with `mode="time"`), to set the value from elsewhere: the reels turn to it. */
  controller?: { setValue: (value: string | null) => boolean; getValue: () => string | null }
  'aria-label'?: string
  'aria-labelledby'?: string
  /** On the picker: its width (it is as wide as its reels by default). */
  className?: string
}

export function GlassDateReel({
  mode = 'datetime',
  value,
  defaultValue,
  onValueChange,
  min,
  max,
  hourCycle,
  locale,
  unavailable,
  minuteStep = 1,
  intro = true,
  controller,
  className = '',
  ...rest
}: GlassDateReelProps) {
  const own = useMemo(() => (mode === 'time' ? createTimeInputController() : createDateInputController()), [mode])
  const ctl = controller ?? own
  const reels = useMemo(() => new Reels(), [])
  // Month names and AM/PM in the page's language; English on the server and while hydrating, as UI SDK's segments are.
  // Followed while the picker is on the page, and handed to UI SDK too: it reads the page's language once, when the
  // picker mounts, and its hour cycle (whether there is an AM/PM reel) comes from it.
  const names = useSyncExternalStore(
    onPageLang,
    () => locale ?? (document.documentElement.lang || navigator.language),
    () => locale ?? 'en-US',
  )
  const [start] = useState(() => (value === undefined && defaultValue === undefined ? nowValue(mode, minuteStep) : defaultValue))
  const segmentsRef = useRef<DateInputSegmentData[]>([])
  const root = useRef<HTMLDivElement>(null)
  const [introState, setIntro] = useState<'wait' | 'play' | 'done'>(intro ? 'wait' : 'done')

  reels.commit = (type, v) => {
    const next = compose(segmentsRef.current, mode, { [type]: v })
    ctl.setValue(next)
  }

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const read = () => {
      reels.reduced =
        media.matches ||
        document.documentElement.classList.contains('reduce-motion') ||
        document.documentElement.classList.contains('a11y-reduce-motion')
    }
    read()
    media.addEventListener('change', read)
    const mo = new MutationObserver(read)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => {
      media.removeEventListener('change', read)
      mo.disconnect()
      reels.stop()
    }
  }, [reels])

  // The way in: the first time half of it is on screen, each reel turns in from DATE_REEL.intro rows
  // back (a reel that ends comes from its other end), one after another, as it fades in.
  useEffect(() => {
    if (introState !== 'wait' || !root.current) return
    const el = root.current
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        io.disconnect()
        let order = 0
        for (const reel of reels.reels.values()) {
          const { spec } = reel
          const to = reel.target
          let from = to - DATE_REEL.intro - order
          if (!spec.cyclic && from < 0) from = to + DATE_REEL.intro + order < spec.count ? to + DATE_REEL.intro + order : to === 0 ? Math.min(spec.count - 1, 1) : 0
          reel.pos = from
          reel.motion = 'glide'
          reel.rate = DATE_REEL.friction
          reel.wait = order * DATE_REEL.stagger + DATE_REEL.reveal.turn
          reel.commit = false
          reels.draw(reel)
          order++
        }
        setIntro('play')
        reels.wake()
      },
      { threshold: 0.5 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [introState, reels])

  const thisYear = new Date().getFullYear()
  const years: [number, number] = [min ? Number(min.slice(0, 4)) || thisYear - 100 : thisYear - 100, max ? Number(max.slice(0, 4)) || thisYear + 20 : thisYear + 20]

  const shared = {
    value,
    defaultValue: start,
    onValueChange,
    min,
    max,
    hourCycle,
    locale: names,
    controller: ctl,
    className: 'relative isolate flex',
    ...rest,
  }

  const render = ({ segments, disabled, readOnly }: { segments: DateInputSegmentData[]; disabled: boolean; readOnly: boolean }) => {
    segmentsRef.current = segments
    return <ReelRow segments={segments} disabled={disabled} readOnly={readOnly} reels={reels} locale={names} step={minuteStep} years={years} mode={mode} ctl={ctl} playing={introState === 'play'} />
  }

  return (
    <div ref={root} data-reel-intro={introState === 'wait' ? '' : undefined} className={`relative inline-flex select-none ${className}`}>
      {mode === 'time' ? (
        <TimeInput {...(shared as ComponentProps<typeof TimeInput>)}>{render as never}</TimeInput>
      ) : (
        <DateInput {...(shared as DateInputProps)} granularity={mode === 'date' ? 'day' : 'minute'} unavailable={unavailable}>
          {render as never}
        </DateInput>
      )}
    </div>
  )
}

function ReelRow({
  segments,
  disabled,
  readOnly,
  reels,
  locale,
  step,
  years,
  mode,
  ctl,
  playing,
}: {
  segments: DateInputSegmentData[]
  disabled: boolean
  readOnly: boolean
  reels: Reels
  locale: string | undefined
  step: number
  years: [number, number]
  mode: GlassDateReelMode
  ctl: { setValue: (value: string | null) => boolean }
  playing: boolean
}) {
  const editable = segments.filter((s) => s.editable)
  const height = 2 * DATE_REEL.radius * DATE_REEL.row

  // A value that changed from outside the reels (a key, a typed digit, the controller, a month that
  // shortens the day) turns the reels to it on the spring, the shorter way round, one after another.
  // A key or a typed digit turns them on the spring a release lands on; the controller, on a softer one.
  useLayoutEffect(() => {
    const pace = performance.now() - reels.keyAt < 250 ? DATE_REEL.spring : DATE_REEL.set
    let order = 0
    for (const s of editable) {
      const reel = reels.reels.get(s.type)
      if (!reel || s.value === null) continue
      const { spec } = reel
      // A value past a reel that ends (a year typed outside its wheel) holds the reel at its end.
      const want = spec.cyclic ? index(spec, s.value) : Math.max(0, Math.min(spec.count - 1, index(spec, s.value)))
      const current = spec.cyclic ? mod(reel.target, spec.count) : reel.target
      reel.value = s.value
      if (want === current) continue
      if (reel.motion === 'drag') continue
      let to = want
      if (spec.cyclic) {
        const n = spec.count
        let d = mod(want - current, n)
        if (d > n / 2) d -= n
        to = reel.target + d
      }
      reels.settle(reel, to, { wait: order * DATE_REEL.stagger, pace })
      order++
    }
  })

  return (
    <>
      {/* The band: one flat fill across every reel, behind the entry each one holds. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 z-[1] rounded-xl bg-black/[0.05] dark:bg-white/[0.1]"
        style={{ top: height / 2 - DATE_REEL.row / 2, height: DATE_REEL.row }}
      />
      {editable.map((s, i) => (
        <ReelColumn key={s.type} segment={s} disabled={disabled} readOnly={readOnly} order={i} reels={reels} locale={locale} step={step} years={years} mode={mode} ctl={ctl} height={height} playing={playing} />
      ))}
      {/* The text between segments (slashes, a colon) is UI SDK's and stays out of sight: reels stand side by side. */}
      {segments.map((s) => (s.editable ? null : <Segment key={s.key} mode={mode} segment={s} className="hidden" />))}
    </>
  )
}

function Segment({ mode, ...props }: { mode: GlassDateReelMode } & ComponentProps<typeof DateInputSegment>) {
  return mode === 'time' ? <TimeInputSegment {...(props as ComponentProps<typeof TimeInputSegment>)} /> : <DateInputSegment {...props} />
}

function ReelColumn({
  segment,
  disabled,
  readOnly,
  order,
  reels,
  locale,
  step,
  years,
  mode,
  ctl,
  height,
  playing,
}: {
  segment: DateInputSegmentData
  disabled: boolean
  readOnly: boolean
  order: number
  reels: Reels
  locale: string | undefined
  step: number
  years: [number, number]
  mode: GlassDateReelMode
  ctl: { setValue: (value: string | null) => boolean }
  height: number
  playing: boolean
}) {
  const el = useRef<HTMLDivElement>(null)
  const drum = useRef<HTMLSpanElement>(null)
  const lens = useRef<HTMLSpanElement>(null)
  const [minYear, maxYear] = years
  const { type: segType, min: segMin, max: segMax, value: segValue } = segment
  const segValueRef = useRef(segValue)
  segValueRef.current = segValue
  const spec = useMemo(
    () => specOf(segType, segMin, segMax, locale, step, minYear, maxYear),
    [segType, segMin, segMax, locale, step, minYear, maxYear],
  )

  // The reel's model: made once, its entries kept up to date (a month changes the days).
  useLayoutEffect(() => {
    const currentValue = segValueRef.current
    let reel = reels.reels.get(segType)
    const raw = currentValue === null ? 0 : index(spec, currentValue)
    const at = spec.cyclic ? raw : Math.max(0, Math.min(spec.count - 1, raw))
    if (!reel) {
      reel = {
        spec,
        pos: at,
        target: at,
        value: currentValue,
        motion: 'rest',
        spring: { x: at, v: 0 },
        pace: DATE_REEL.spring,
        rate: DATE_REEL.friction,
        wait: 0,
        commit: false,
        wheelTarget: at,
        wheelIdle: 0,
        drag: null,
        el: null,
        drum: [],
        lens: [],
        shown: [],
      }
      reels.reels.set(segType, reel)
    } else if (reel.spec !== spec) {
      const resting = reel.motion === 'rest'
      reel.spec = spec
      if (resting) reel.pos = reel.target = reel.spring.x = at
    }
    reel.el = el.current
    reel.drum = Array.from(drum.current?.children ?? []) as HTMLElement[]
    reel.lens = Array.from(lens.current?.children ?? []) as HTMLElement[]
    reel.shown = []
    reels.draw(reel)
  }, [reels, segType, spec])

  useEffect(() => () => void reels.reels.delete(segment.type), [reels, segment.type])

  // The wheel turns the reel too (not the page); it lands on the nearest entry once the wheel stops.
  useEffect(() => {
    const node = el.current
    if (!node) return
    const onWheel = (e: WheelEvent) => {
      const reel = reels.reels.get(segment.type)
      if (!reel || disabled || readOnly) return
      e.preventDefault()
      const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * node.clientHeight : e.deltaY
      if (reel.motion !== 'wheel') {
        reel.wheelTarget = reel.motion === 'rest' ? reel.target : reel.pos
        reel.spring.x = reel.pos
      }
      reel.motion = 'wheel'
      reel.commit = true
      reel.wait = 0
      reel.wheelIdle = 0
      reel.wheelTarget += dy / DATE_REEL.wheel
      if (!spec.cyclic) reel.wheelTarget = Math.max(0, Math.min(spec.count - 1, reel.wheelTarget))
      reels.wake()
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [reels, segment.type, disabled, readOnly, spec])

  const rowPx = DATE_REEL.drag

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const reel = reels.reels.get(segment.type)
    if (!reel || disabled || e.button !== 0) return
    // The press focuses the reel's input (for the keyboard) without placing a caret or selecting,
    // and without the focus ring: an input shows it however it was focused, so a press marks it
    // (`data-pressed`) and the ring waits for a key.
    e.preventDefault()
    const input = e.currentTarget.querySelector('input') as HTMLInputElement | null
    if (input) {
      input.dataset.pressed = ''
      input.focus({ preventScroll: true })
    }
    if (readOnly) return
    e.currentTarget.setPointerCapture(e.pointerId)
    // A reel caught while it turns stops where it is.
    reel.motion = 'drag'
    reel.wait = 0
    reel.drag = { y0: e.clientY, pos0: reel.pos, samples: [{ t: performance.now(), y: e.clientY }], moved: 0, pointer: e.pointerId }
    e.currentTarget.closest('[data-slot]')?.setAttribute('data-dragging', '')
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const reel = reels.reels.get(segment.type)
    const drag = reel?.drag
    if (!reel || !drag || drag.pointer !== e.pointerId) return
    drag.moved = Math.max(drag.moved, Math.abs(e.clientY - drag.y0))
    drag.samples.push({ t: performance.now(), y: e.clientY })
    if (drag.samples.length > 8) drag.samples.shift()
    // One row per row of arc at the band: the drum's face moves with the finger.
    const raw = drag.pos0 - (e.clientY - drag.y0) / rowPx
    const { limit, resistance } = DATE_REEL.stretch
    const last = reel.spec.count - 1
    reel.pos = reel.spec.cyclic ? raw : raw < 0 ? -rubberBand(-raw, limit, resistance) : raw > last ? last + rubberBand(raw - last, limit, resistance) : raw
    reels.draw(reel)
  }

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const reel = reels.reels.get(segment.type)
    const drag = reel?.drag
    if (!reel || !drag || drag.pointer !== e.pointerId) return
    reel.drag = null
    e.currentTarget.closest('[data-slot]')?.removeAttribute('data-dragging')
    const { spec } = reel
    // A tap off the band turns the entry that was tapped in.
    if (drag.moved < 4 && e.type === 'pointerup') {
      const box = e.currentTarget.getBoundingClientRect()
      const R = DATE_REEL.radius * DATE_REEL.row
      const y = Math.max(-1, Math.min(1, (e.clientY - (box.top + box.height / 2)) / R))
      const rows = Math.asin(y) / DATE_REEL.angle
      reels.settle(reel, reels.land(reel, reel.pos + rows), { commit: true })
      return
    }
    // The finger's speed over its last moves (60 ms), in entries a second: none if it had stopped.
    const now = performance.now()
    const recent = drag.samples.filter((s) => now - s.t < 60)
    const first = recent[0]
    const end = recent[recent.length - 1]
    const span = first && end ? (end.t - first.t) / 1000 : 0
    const v = span > 0.004 ? -((end.y - first.y) / rowPx) / span : 0
    reel.spring.v = v
    const past = !spec.cyclic && (reel.pos < 0 || reel.pos > spec.count - 1)
    if (!past && Math.abs(v) > 0.5) {
      // A flick glides on and slows by friction; it lands on the entry it reaches, and the glide is
      // reshaped a little so that it ends there exactly.
      const target = reels.land(reel, reel.pos + v / DATE_REEL.friction)
      const rate = v / (target - reel.pos)
      if (rate > 1 && rate < 8) {
        reel.target = target
        reel.rate = rate
        reel.motion = 'glide'
        reel.commit = true
        reel.wait = 0
        reels.wake()
        return
      }
      reels.settle(reel, target, { commit: true })
      reel.spring.v = v
      return
    }
    reels.settle(reel, reels.land(reel, reel.pos), { commit: true })
  }

  // Keys the reel takes over from UI SDK. With a minute step, the arrow keys go from entry to entry
  // (UI SDK steps by one minute), and a typed minute between two entries is taken to the nearer one
  // when the reel is left. The year reel ends where its wheel ends (UI SDK's year runs from 1 to
  // 9999 and goes round): Home and End go to its first and last year, and the arrows stop there.
  const onKeyDownCapture = (e: KeyboardEvent) => {
    reels.keyAt = performance.now()
    if (e.key !== 'Shift' && e.target instanceof HTMLElement) delete e.target.dataset.pressed
    if (readOnly || disabled || segment.value === null) return
    const at = index(spec, segment.value)
    let to: number | null = null
    if (spec.type === 'year') {
      const by = { ArrowUp: 1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key]
      if (e.key === 'Home') to = 0
      else if (e.key === 'End') to = spec.count - 1
      else if (by) to = Math.max(0, Math.min(spec.count - 1, at + by))
    } else if (spec.step > 1) {
      const by = { ArrowUp: 1, ArrowDown: -1, PageUp: 3, PageDown: -3 }[e.key]
      if (by) to = at + by
    }
    if (to === null) return
    e.preventDefault()
    e.stopPropagation()
    ctl.setValue(compose(reelSegments(reels), mode, { [spec.type]: valueAt(spec, to) }))
  }
  const onBlur = (e: FocusEvent<HTMLInputElement>) => {
    delete e.currentTarget.dataset.pressed
    if (spec.step === 1 || segment.value === null || segment.value % spec.step === 0) return
    ctl.setValue(compose(reelSegments(reels), mode, { minute: valueAt(spec, index(spec, segment.value)) }))
  }

  const labels = useMemo(
    () =>
      Array.from({ length: Math.min(spec.count, 400) }, (_, idx) => {
        const val = spec.min + idx * spec.step
        return { id: `${spec.type}-${val}`, text: spec.label(val) }
      }),
    [spec],
  )
  const item = 'absolute inset-x-0 top-1/2 text-center whitespace-nowrap in-data-dragging:will-change-transform'
  const itemStyle: CSSProperties = { height: DATE_REEL.row, marginTop: -DATE_REEL.row / 2, lineHeight: `${DATE_REEL.row}px`, opacity: 0 }

  return (
    <div
      ref={el}
      data-reel={segment.type}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDownCapture={onKeyDownCapture}
      className="relative cursor-grab touch-none px-2 text-lg tabular-nums in-data-dragging:cursor-grabbing in-data-disabled:cursor-default in-data-disabled:opacity-50"
      style={{ height, '--reel-i': order } as CSSProperties}
    >
      {/* As wide as its widest entry. */}
      <span aria-hidden="true" className="invisible grid font-medium" style={{ height: DATE_REEL.row, lineHeight: `${DATE_REEL.row}px`, marginTop: height / 2 - DATE_REEL.row / 2 }}>
        {labels.map((entry) => (
          <span key={entry.id} className="col-start-1 row-start-1 whitespace-nowrap">
            {entry.text}
          </span>
        ))}
      </span>
      {/* The drum: every row, faint, under the band. */}
      <span
        ref={drum}
        aria-hidden="true"
        data-reel-drum=""
        className="pointer-events-none absolute inset-x-2 inset-y-0 z-0 text-neutral-500 in-data-reel-intro:opacity-0 dark:text-neutral-400"
        style={{ transition: fade(playing ? order : 0) }}
      >
        {SLOT_IDS.map((slotId) => (
          <span key={`drum-${slotId}`} data-reel-item="" className={item} style={itemStyle} />
        ))}
      </span>
      {/* What the band holds, sharp, over it. */}
      <span
        ref={lens}
        aria-hidden="true"
        data-reel-drum=""
        data-reel-window=""
        className="pointer-events-none absolute inset-x-2 z-[2] overflow-hidden font-medium text-neutral-900 in-data-reel-intro:opacity-0 in-data-invalid:text-[#FF3B30] dark:text-white dark:in-data-invalid:text-[#FF453A]"
        style={{ top: height / 2 - DATE_REEL.row / 2, height: DATE_REEL.row, transition: fade(playing ? order : 0) }}
      >
        {SLOT_IDS.map((slotId) => (
          <span key={`lens-${slotId}`} data-reel-item="" className={item} style={{ ...itemStyle, top: DATE_REEL.row / 2 }} />
        ))}
      </span>
      {/* UI SDK's segment: the spinbutton the keyboard, the form and assistive technology use, over the
          whole reel, its text out of sight. No on-screen keyboard: on a phone the reel is turned.
          UI SDK selects the segment's text whenever its value changes while it has focus. iOS draws
          that selection itself, over the page, and ignores ::selection on a field: a dark box at the
          start of the reel, in the band, all the while it turns. It leaves out the selection of a
          field that is fully transparent, so a field focused by a press is (`data-pressed`). */}
      <Segment
        mode={mode}
        segment={segment}
        inputMode="none"
        onBlur={onBlur}
        className="absolute inset-0 z-[3] size-full cursor-[inherit] appearance-none rounded-xl bg-transparent text-transparent caret-transparent focus-visible:outline-2 focus-visible:outline-transparent selection:bg-transparent data-pressed:opacity-0 focus-visible:not-data-pressed:ring-2 focus-visible:not-data-pressed:ring-[var(--fs-accent)]"
      />
    </div>
  )
}

export default GlassDateReel
