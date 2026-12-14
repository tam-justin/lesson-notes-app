import { Plus, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { uid } from '../lib/ids'
import { useStore } from '../store'
import type { ActivityKey, ConceptEntry } from '../types'
import { RatingPicker } from './Rating'
import { Button, Input, Select, Textarea } from './ui'

export function ConceptEditor({
  concepts,
  onChange,
  lastWeek = [],
}: {
  concepts: ConceptEntry[]
  onChange: (c: ConceptEntry[]) => void
  /** Concept names from the previous lesson, offered as one-tap chips. */
  lastWeek?: string[]
}) {
  const { data } = useStore()
  const [name, setName] = useState('')
  // Concepts whose detail box was opened with "Add detail"; a box with text in it is always open.
  const [detailOpen, setDetailOpen] = useState<Set<string>>(new Set())
  const detailRefs = useRef(new Map<string, HTMLTextAreaElement>())
  // The last concept removed, so it can be put back where it was.
  const [removed, setRemoved] = useState<{ entry: ConceptEntry; index: number } | null>(null)
  // The concept added most recently in this session: only it animates in, so existing rows don't move on load.
  const [added, setAdded] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const undoRef = useRef<HTMLButtonElement>(null)
  const listId = useId()
  const inputId = useId()
  const known = [
    ...new Set(data.lessons.flatMap((l) => l.concepts.map((c) => c.name))),
  ]

  // `fromChip` adds one of last week's concepts, so whatever is half-typed in the box is left alone.
  const add = (n = name.trim(), fromChip = false) => {
    if (!n) return
    // New concepts start unrated: a default rating would put a judgement in the note that nobody made.
    // A name already in the list is allowed on purpose: the same concept can go in both sections, rated differently.
    const id = uid()
    onChange([...concepts, { id, name: n, comment: '' }])
    setAdded(id)
    if (!fromChip) setName('')
    setRemoved(null)
  }
  const have = new Set(concepts.map((c) => c.name.trim().toLowerCase()))
  // De-duplicated the same way as the check against this week's list, so "Loops" and "loops" make one chip.
  const repeat = [...new Map(lastWeek.map((n) => [n.trim().toLowerCase(), n] as const)).entries()]
    .filter(([k]) => !have.has(k))
    .map(([, n]) => n)

  const openDetail = (id: string) => {
    setDetailOpen((s) => new Set(s).add(id))
    requestAnimationFrame(() => detailRefs.current.get(id)?.focus())
  }
  const closeEmptyDetail = (c: ConceptEntry) => {
    if (c.comment.trim()) return
    setDetailOpen((s) => {
      const next = new Set(s)
      next.delete(c.id)
      return next
    })
  }
  // The same concept can be listed twice (once per section), so its controls say which entry they belong to.
  const label = (c: ConceptEntry) => {
    const same = concepts.filter((x) => x.name.trim().toLowerCase() === c.name.trim().toLowerCase())
    if (same.length < 2) return c.name
    const where = c.inNote === 'warmup' ? 'in Warm-up' : c.inNote === 'main' ? 'in Main Activity' : ''
    const clash = same.filter((x) => x.inNote === c.inNote).length > 1
    return `${c.name} (${clash || !where ? `${same.indexOf(c) + 1} of ${same.length}` : where})`
  }
  const patch = (id: string, p: Partial<ConceptEntry>) =>
    onChange(concepts.map((c) => (c.id === id ? { ...c, ...p } : c)))

  const remove = (c: ConceptEntry) => {
    const index = concepts.findIndex((x) => x.id === c.id)
    onChange(concepts.filter((x) => x.id !== c.id))
    setRemoved({ entry: c, index })
    // The remove button is gone; Undo is the natural next stop.
    requestAnimationFrame(() => undoRef.current?.focus())
  }

  const undo = () => {
    if (!removed) return
    const next = [...concepts]
    next.splice(Math.min(removed.index, next.length), 0, removed.entry)
    onChange(next)
    setRemoved(null)
    inputRef.current?.focus()
  }

  return (
    <div>
      {/* The section heading already says Concepts; the label is for screen readers. */}
      <label htmlFor={inputId} className="sr-only">Concepts</label>
      <div className="flex gap-2">
        <Input
          ref={inputRef}
          id={inputId}
          value={name}
          list={listId}
          placeholder="Add a concept, e.g. for loops"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())}
        />
        <datalist id={listId}>
          {known.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
        <Button onClick={() => add()} aria-label="Add concept">
          <Plus size={16} /> Add
        </Button>
      </div>
      {repeat.length > 0 && (
        <div role="group" aria-label="Repeat last week’s concepts" className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-xs text-muted" aria-hidden>Last week:</span>
          {repeat.map((n) => (
            <button
              key={n}
              type="button"
              aria-label={`Add ${n}`}
              onClick={() => add(n, true)}
              className="inline-flex min-h-11 items-center gap-1 rounded-sm border border-line px-2 text-xs font-medium text-muted transition-[color,background-color,border-color] duration-100 hover:border-line-strong hover:text-fg md:min-h-8"
            >
              <Plus size={12} aria-hidden />
              {n}
            </button>
          ))}
        </div>
      )}
      {/* Always mounted, so screen readers hear the message when it appears. */}
      <div role="status" className="empty:hidden">
        {removed && (
          <p className="enter mt-2 flex min-h-11 flex-wrap items-center gap-x-2 rounded-md bg-surface-2 px-3 text-sm md:min-h-10">
            <span>{removed.entry.name} removed.</span>
            <button
              ref={undoRef}
              type="button"
              onClick={undo}
              className="-mx-1 min-h-11 rounded-sm px-1 font-semibold underline underline-offset-4 hover:text-fg md:min-h-8"
            >
              Undo
            </button>
          </p>
        )}
      </div>
      {concepts.length > 0 && (
        <ul className="mt-3 space-y-3">
          {concepts.map((c) => (
            <li key={c.id} className={`rounded-md border border-line p-3 ${c.id === added ? 'enter' : ''}`}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="min-w-0 font-semibold">
                  {c.name}
                  {!c.rating && <span className="ml-2 text-sm font-normal text-muted">Not rated yet</span>}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${label(c)}`}
                  className="grid size-11 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-2 md:size-8"
                  onClick={() => remove(c)}
                >
                  <X size={16} />
                </button>
              </div>
              <RatingPicker label={`How ${label(c)} went`} value={c.rating} onChange={(rating) => patch(c.id, { rating })} />
              {/* The note form lists concepts on its own, so a concept is only written into the text when asked. */}
              <label className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                <span>In note text</span>
                <Select
                  className="w-auto"
                  aria-label={`In note text: ${label(c)}`}
                  value={c.inNote ?? ''}
                  onChange={(e) => {
                    const v = e.target.value as ActivityKey | ''
                    onChange(concepts.map((x) => {
                      if (x.id !== c.id) return x
                      const { inNote: _, ...rest } = x
                      return v ? { ...rest, inNote: v } : rest
                    }))
                  }}
                >
                  <option value="">Not mentioned</option>
                  <option value="warmup">In Warm-up</option>
                  <option value="main">In Main Activity</option>
                </Select>
              </label>
              {c.comment || detailOpen.has(c.id) ? (
                // A one-line box that grows with its text, so a long detail wraps instead of being cut off.
                <Textarea
                  ref={(el) => {
                    if (el) detailRefs.current.set(c.id, el)
                    else detailRefs.current.delete(c.id)
                  }}
                  rows={1}
                  className="enter field-sizing-content mt-2 min-h-11 resize-none md:min-h-10"
                  value={c.comment}
                  placeholder="Optional detail"
                  aria-label={`Detail for ${label(c)}`}
                  onChange={(e) => patch(c.id, { comment: e.target.value })}
                  // Keep the box while it has focus, even if its text is cleared to retype it; only leaving closes it.
                  onFocus={() => setDetailOpen((s) => (s.has(c.id) ? s : new Set(s).add(c.id)))}
                  onBlur={() => closeEmptyDetail(c)}
                  onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                />
              ) : (
                <button
                  type="button"
                  aria-label={`Add detail for ${label(c)}`}
                  onClick={() => openDetail(c.id)}
                  className="mt-1 inline-flex min-h-11 items-center gap-1 rounded-sm text-sm font-medium text-muted hover:text-fg md:min-h-8"
                >
                  <Plus size={14} aria-hidden /> Add detail
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
