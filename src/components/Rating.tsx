import { useId, useRef, useState } from 'react'
import { RATING_LABELS, type Rating } from '../types'

const LEVELS: Rating[] = [1, 2, 3, 4]

const TIP_KEY = 'lesson-notes:rating-tip'
const tipSeen = () => {
  try {
    return localStorage.getItem(TIP_KEY) === 'seen'
  } catch {
    return true
  }
}
const markTipSeen = () => {
  try {
    localStorage.setItem(TIP_KEY, 'seen')
  } catch {
    /* storage unavailable */
  }
}
/** Keyboard focus only: a tap or click on a rating does not need a keyboard hint. */
const focusVisible = (el: EventTarget) => {
  try {
    return el instanceof Element && el.matches(':focus-visible')
  } catch {
    return false
  }
}

/** A ring that fills with the rating. Unrated is the empty ring. */
export function Glyph({ rating, size = 14 }: { rating?: Rating; size?: number }) {
  const c = 7
  const r = 5.6
  if (!rating)
    return (
      <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden style={{ color: 'var(--fg-muted)' }}>
        <circle cx={c} cy={c} r={r} fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.2 2" />
      </svg>
    )
  const a = (2 * Math.PI * rating) / 4
  const x = c + r * Math.sin(a)
  const y = c - r * Math.cos(a)
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden style={{ color: `var(--r${rating}-glyph)` }}>
      <circle cx={c} cy={c} r={r} fill="none" stroke="currentColor" strokeWidth="1.5" />
      {rating < 4 ? (
        <path d={`M${c} ${c} L${c} ${c - r} A${r} ${r} 0 ${rating > 2 ? 1 : 0} 1 ${x} ${y} Z`} fill="currentColor" />
      ) : (
        <>
          <circle cx={c} cy={c} r={r + 0.7} fill="currentColor" />
          <path d="M4.3 7.2l2 2 3.5-4" fill="none" stroke="var(--surface)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  )
}

const chipStyle = (r: Rating) => ({
  background: `var(--r${r}-bg)`,
  color: `var(--r${r}-fg)`,
  borderColor: `color-mix(in srgb, var(--r${r}-glyph) 35%, transparent)`,
})

export function RatingChip({ rating, compact }: { rating: Rating; compact?: boolean }) {
  return (
    <span
      title={RATING_LABELS[rating]}
      role={compact ? 'img' : undefined}
      aria-label={compact ? RATING_LABELS[rating] : undefined}
      className={`inline-flex items-center gap-1.5 rounded-sm border text-xs font-medium ${compact ? 'size-7 justify-center' : 'h-6 px-2'}`}
      style={chipStyle(rating)}
    >
      <Glyph rating={rating} />
      {!compact && RATING_LABELS[rating]}
    </span>
  )
}

export function RatingPicker({
  value,
  onChange,
  label,
}: {
  /** Undefined while the concept is not rated yet: no option is checked. */
  value?: Rating
  onChange: (r: Rating) => void
  label: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const tipId = useId()
  const [tip, setTip] = useState(false)
  const move = (to: number) => {
    const next = (((to - 1 + 4) % 4) + 1) as Rating
    onChange(next)
    ref.current?.querySelectorAll<HTMLButtonElement>('[role=radio]')[next - 1]?.focus()
  }
  return (
    <div>
      <div
        ref={ref}
        role="radiogroup"
        aria-label={label}
        aria-describedby={tip ? tipId : undefined}
        className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-1.5"
        // The shortcut hint shows the first time a rating group gets keyboard focus, and never again once it is left.
        onFocus={(e) => !tip && !tipSeen() && focusVisible(e.target) && setTip(true)}
        onBlur={(e) => {
          if (!tip || ref.current?.contains(e.relatedTarget as Node | null)) return
          setTip(false)
          markTipSeen()
        }}
        onKeyDown={(e) => {
          // From unrated, the arrows start at either end of the scale.
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            e.preventDefault()
            move(value ? value + 1 : 1)
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            e.preventDefault()
            move(value ? value - 1 : 4)
          } else if (/^[1-4]$/.test(e.key)) move(Number(e.key))
        }}
      >
        {LEVELS.map((r) => {
          const on = r === value
          return (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={on}
              // With nothing checked, the first option takes the group's tab stop.
              tabIndex={on || (!value && r === 1) ? 0 : -1}
              onClick={() => onChange(r)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-sm border px-2 text-xs font-medium transition-transform duration-200 md:min-h-8"
              style={{
                ...(on
                  ? { ...chipStyle(r), boxShadow: `0 0 0 2px var(--r${r}-glyph)`, transform: 'scale(1.02)' }
                  : { background: 'transparent', color: 'var(--fg-muted)', borderColor: 'var(--border)' }),
              }}
            >
              <Glyph rating={r} />
              {RATING_LABELS[r]}
            </button>
          )
        })}
      </div>
      {/* Keyboard-only and shown once, so it appears instantly rather than animating in. */}
      {tip && (
        <p id={tipId} className="mt-1 text-xs text-muted">
          Tip: press <kbd className="font-sans font-semibold">1</kbd>–<kbd className="font-sans font-semibold">4</kbd> to rate
        </p>
      )}
    </div>
  )
}
