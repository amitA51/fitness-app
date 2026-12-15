'use client'

import { useEffect, useRef } from 'react'

import { POPUP_CANVAS_STYLE, type GlassPopup, type GlassPopupFrom, type GlassPopupOpening } from './glass-popup-utils'

export type { GlassPopup, GlassPopupFrom, GlassPopupOpening }

/** The surface's share of the glass: the first child of the popup's content. */
export function GlassPopupSurface({ popup: morph }: { popup: GlassPopup }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const holdRef = useRef<HTMLSpanElement>(null)
  const shadowRef = useRef<HTMLSpanElement>(null)
  useEffect(() => morph.setPanel(canvasRef.current, holdRef.current, shadowRef.current), [morph])
  return (
    <>
      <canvas ref={canvasRef} aria-hidden="true" tabIndex={-1} style={POPUP_CANVAS_STYLE} />
      <span ref={holdRef} aria-hidden="true" data-glass-hold="" />
      <span ref={shadowRef} aria-hidden="true" data-glass-card-shadow="" />
    </>
  )
}
