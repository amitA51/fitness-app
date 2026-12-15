'use client'

import { useEffect, useRef } from 'react'

import { GlassStyles } from './glass-layer'
import { GLASS_POPUP_CSS, POPUP_CANVAS_STYLE, type GlassPopup } from './glass-popup-utils'

/** The anchor's share of the glass: the first child of the control that opens the popup. */
export function GlassPopupAnchor({ popup }: { popup: GlassPopup }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => popup.setTrigger(canvasRef.current), [popup])
  return (
    <>
      <GlassStyles />
      <style href="liquid-glass-popup" precedence="default">
        {GLASS_POPUP_CSS}
      </style>
      <canvas ref={canvasRef} aria-hidden="true" tabIndex={-1} style={POPUP_CANVAS_STYLE} />
    </>
  )
}
