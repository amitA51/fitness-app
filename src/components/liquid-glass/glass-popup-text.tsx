'use client'

import type { CSSProperties } from 'react'

/**
 * The label of a morphing control, coming back letter by letter the moment the surface is back in,
 * with the control's swell. `delay` (seconds) starts it that much later. Read aloud as one string.
 */
export function GlassPopupText({ children, delay = 0, className }: { children: string; delay?: number; className?: string }) {
  const glyphs = Array.from(children, (char, idx) => ({ id: `${idx}-${char}`, char, idx }))
  return (
    <span className={className}>
      <span className="sr-only">{children}</span>
      <span aria-hidden="true" style={{ '--glass-at': `${delay}s` } as CSSProperties}>
        {glyphs.map((glyph) => (
          <span key={glyph.id} data-glass-char="" style={{ '--glass-c': glyph.idx } as CSSProperties}>
            {glyph.char}
          </span>
        ))}
      </span>
    </span>
  )
}
