import { Plus, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { uid } from '../lib/ids'
import { useStore } from '../store'
import type { ConceptEntry } from '../types'
import { RatingPicker } from './Rating'
import { Button, Input, Textarea } from './ui'

export function ConceptEditor({
  concepts,
  onChange,
  section,
}: {
  concepts: ConceptEntry[]
  onChange: (c: ConceptEntry[]) => void
  /** The activity these concepts belong to, so each concept box has its own name ("Warmup concepts"). */
  section: string
}) {
  const { data } = useStore()
  const [name, setName] = useState('')
  // The last concept removed, so it can be put back where it was.
  const [removed, setRemoved] = useState<{ entry: ConceptEntry; index: number } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const undoRef = useRef<HTMLButtonElement>(null)
  const listId = useId()
  const inputId = useId()
  const known = [
    ...new Set(data.lessons.flatMap((l) => [...l.warmup.concepts, ...l.main.concepts].map((c) => c.name))),
  ]

  const add = () => {
    const n = name.trim()
    if (!n) return
    // New concepts start unrated: a default rating would put a judgement in the note that nobody made.
    onChange([...concepts, { id: uid(), name: n, comment: '' }])
    setName('')
    setRemoved(null)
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
      <label htmlFor={inputId} className="mb-1 block text-xs font-semibold uppercase tracking-[0.06em] text-muted">
        <span className="sr-only">{section} </span>Concepts
      </label>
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
        <Button onClick={add} aria-label="Add concept">
          <Plus size={16} /> Add
        </Button>
      </div>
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
            <li key={c.id} className="rounded-md border border-line p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="min-w-0 font-semibold">
                  {c.name}
                  {!c.rating && <span className="ml-2 text-sm font-normal text-muted">Not rated yet</span>}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${c.name}`}
                  className="grid size-11 shrink-0 place-items-center rounded-md text-muted hover:bg-surface-2 md:size-8"
                  onClick={() => remove(c)}
                >
                  <X size={16} />
                </button>
              </div>
              <RatingPicker label={`How ${c.name} went`} value={c.rating} onChange={(rating) => patch(c.id, { rating })} />
              {/* A one-line box that grows with its text, so a long detail wraps instead of being cut off. */}
              <Textarea
                rows={1}
                className="field-sizing-content mt-2 min-h-11 resize-none md:min-h-10"
                value={c.comment}
                placeholder="Optional detail"
                aria-label={`Detail for ${c.name}`}
                onChange={(e) => patch(c.id, { comment: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
