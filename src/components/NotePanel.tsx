import { Check, ChevronRight, Copy, Lock, RotateCcw, Sparkles, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  getReviewEnabled, getSavedModelId, loadEngine, LOW_MEMORY_MODEL, LOW_MEMORY_NOTE, MODELS, polishSection, recommendedModelId,
  setModelId, setReviewEnabled, webgpuAvailable,
} from '../lib/llm'
import {
  activityName, blankSections, requiredTerms, resolveNote, sectionFacts, sectionLabel, toHtml, toPlain, unratedCount, type ResolvedSection,
} from '../lib/note'
import { TERMS } from '../lib/polish'
import type { Lesson, NoteEdit, Student } from '../types'
import { Button, ConfirmDialog, Select, Textarea } from './ui'

type Format = 'rich' | 'plain'

/** A section whose polish failed the checks, with what went wrong in plain words. */
interface Rejected {
  heading: string
  reasons: string[]
}

const q = (s: string) => `“${s}”`
// polish.ts joins term lists with TERMS ("; "), because a term itself can contain a comma ("if, else").
const quoteList = (list: string) => list.split(TERMS).map(q).join(', ')

/** The checks in lib/polish.ts describe problems for the model; these say the same thing to the instructor. */
const REASONS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^it left out: (.+)/, (m) => `It dropped ${quoteList(m[1])}`],
  [/gendered pronouns \((.+?)\)/, (m) => `It used ${quoteList(m[1])}`],
  [/activity name "(.+?)"/, (m) => `It changed or dropped the activity name ${q(m[1])}`],
  [/quoted text "(.+?)"/, (m) => `It changed or dropped your quote ${q(m[1])}`],
  [/filler words not in the facts: (.+)/, (m) => `It added words you didn’t write: ${quoteList(m[1])}`],
  [/put back details the instructor removed: (.+)/, (m) => `It put back ${quoteList(m[1])}, which you removed`],
  [/added content that is not in the draft: (.+)/, (m) => `It added ${quoteList(m[1])}`],
  [/dropped numbers from the source: (.+)/, (m) => `It dropped ${quoteList(m[1])}`],
  [/dropped or rewrote a detail: "(.+?)"/, (m) => `It dropped or reworded ${q(m[1])}`],
  [/changed "we"/, () => 'It changed “we” to a name or “they”'],
  [/added a sentence that is not in the facts: "(.+?)"/, (m) => `It added a sentence: ${q(m[1])}`],
  [/merged paragraphs/, () => 'It merged your paragraphs'],
  [/instructor's notes in the same paragraph/, () => 'It ran your notes into the paragraph before'],
  [/put text in quotes/, () => 'It put quotes around text that isn’t an activity name'],
  [/much longer/, () => 'It was much longer than your notes'],
]

const humanReason = (problem: string) => {
  for (const [re, say] of REASONS) {
    const m = problem.match(re)
    if (m) return say(m)
  }
  return problem.charAt(0).toUpperCase() + problem.slice(1)
}

const textareaId = (i: number) => `note-text-${i}`

/** The parent-facing note. It is always derived from the lesson; hand edits are kept as per-section overrides. */
export function NotePanel({
  student,
  lesson,
  onChange,
}: {
  student: Pick<Student, 'firstName'>
  lesson: Lesson
  onChange: (patch: Partial<Lesson>) => void
}) {
  const note = resolveNote(student, lesson)
  const [copied, setCopied] = useState<Format | null>(null)
  // Copying marked the note as written just now, so offer to take that back.
  const [autoMarked, setAutoMarked] = useState(false)
  const [progress, setProgress] = useState<{ pct: number; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [undo, setUndo] = useState<Lesson['noteEdits'] | null>(null)
  // An explicit choice wins; otherwise use whatever this device's GPU can handle (decided once the adapter answers).
  const [recommended, setRecommended] = useState<string>(MODELS[0].id)
  const [chosen, setChosen] = useState<string | null>(getSavedModelId)
  const modelId = chosen ?? recommended
  const model = MODELS.find((m) => m.id === modelId) ?? MODELS[0]
  useEffect(() => {
    let live = true
    recommendedModelId().then((id) => live && setRecommended(id))
    return () => {
      live = false
    }
  }, [])
  const [review, setReview] = useState(getReviewEnabled)
  const [kept, setKept] = useState<Rejected[]>([])
  const [confirmReset, setConfirmReset] = useState(false)
  const copiedTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(copiedTimer.current), [])
  const canPolish = webgpuAvailable()
  const hasNote = note.some((s) => s.edited) || lesson.noteWritten
  const blanks = blankSections(note)
  // With every section blank there is nothing to polish (a multi-GB model download), copy, or mark as written.
  const empty = blanks.length === note.length
  const unrated = unratedCount(lesson)
  const rate = unrated ? `Rate ${unrated} ${unrated === 1 ? 'concept' : 'concepts'} to add ${unrated === 1 ? 'it' : 'them'} to the note.` : ''
  const draftStatus = empty
    ? `Nothing to copy yet. Fill in the lesson first, or type in the sections below.${rate && ` ${rate}`}`
    : blanks.length
      ? `Still blank: ${blanks.join(', ')}.${rate && ` ${rate}`} You can still copy the note.`
      : rate

  const setEdits = (noteEdits: Lesson['noteEdits']) => onChange({ noteEdits })

  const setText = (s: ResolvedSection, text: string) => {
    const edits = { ...lesson.noteEdits }
    if (text === s.generated) delete edits[s.heading]
    else edits[s.heading] = { text, baseline: lesson.noteEdits[s.heading]?.baseline ?? s.generated }
    setEdits(edits)
  }

  const reset = (s: ResolvedSection) => {
    const edits = { ...lesson.noteEdits }
    delete edits[s.heading]
    setEdits(edits)
  }

  const keepMine = (s: ResolvedSection) =>
    setEdits({ ...lesson.noteEdits, [s.heading]: { text: s.body, baseline: s.generated } })

  const copy = async (f: Format) => {
    try {
      if (f === 'rich' && 'ClipboardItem' in window) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([toHtml(note)], { type: 'text/html' }),
            'text/plain': new Blob([toPlain(note)], { type: 'text/plain' }),
          }),
        ])
      } else {
        await navigator.clipboard.writeText(toPlain(note))
      }
      setError('')
      setCopied(f)
      // Copying is how a note gets sent, so it counts as written; Undo is right there if it was only a test.
      if (!lesson.noteWritten) {
        onChange({ noteWritten: true })
        setAutoMarked(true)
      }
      window.clearTimeout(copiedTimer.current)
      copiedTimer.current = window.setTimeout(() => setCopied(null), 1600)
    } catch {
      setError("Copy was blocked by the browser. Select the text and copy it manually.")
    }
  }

  const polish = async () => {
    setError('')
    setKept([])
    setBusy(true)
    let loaded = false
    let polishedSome = false
    try {
      const engine = await loadEngine(modelId, (fraction, text) => setProgress({ pct: Math.round(fraction * 100), text }))
      loaded = true
      setProgress(null)
      setUndo(lesson.noteEdits)
      const edits: Record<string, NoteEdit> = { ...lesson.noteEdits }
      const rejected: Rejected[] = []
      for (const s of note) {
        if (!s.body.trim()) continue
        // A hand-edited section is the instructor's text: lightly edit it. Otherwise work from the lesson's facts.
        const draft = s.edited ? s.body.trim() : undefined
        const facts = draft ? [draft] : sectionFacts(student, lesson, s.heading)
        const known = requiredTerms(lesson, s.heading)
        const required = draft ? [] : known
        const result = await polishSection(engine, {
          student: student.firstName, heading: s.heading, facts, draft, knownTerms: known, required, modelId, review,
          activity: activityName(lesson, s.heading),
        })
        if (result.ok) {
          edits[s.heading] = { text: result.text, baseline: s.generated }
          onChange({ noteEdits: { ...edits } })
          polishedSome = true
        } else {
          const reasons = result.problems.slice(0, 3).map(humanReason)
          rejected.push({ heading: s.heading, reasons: reasons.length ? reasons : ['It failed the checks'] })
        }
      }
      setKept(rejected)
    } catch (e) {
      setProgress(null)
      // Sections are saved as they pass, so a failure part-way leaves the earlier ones polished.
      const state = polishedSome
        ? 'Sections polished before the error keep the AI text; Undo polish restores them.'
        : 'Your draft is unchanged.'
      const msg = e instanceof Error ? e.message : String(e)
      if (!loaded && /fetch|network|download|quota|storage|offline/i.test(msg)) {
        setError(`The AI model couldn’t be downloaded. ${state} Check your connection and free disk space, then try again.`)
      } else {
        // Otherwise the usual cause is running out of GPU memory.
        const smaller = modelId === LOW_MEMORY_MODEL ? '' : ', or choose the smaller model in AI options'
        setError(`The AI model couldn’t run on this device. ${state} Close other tabs and try again${smaller}.`)
      }
    } finally {
      setBusy(false)
    }
  }

  const focusSection = (heading: string) => {
    const i = note.findIndex((s) => s.heading === heading)
    document.getElementById(textareaId(i))?.focus()
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="flex items-center gap-2 text-sm text-muted">
          <Lock size={14} aria-hidden /> Private notes are not included. This draft updates as you fill in the lesson.
        </p>
        {/* One always-mounted status, so changes to it are announced. Neutral: nothing here needs fixing. */}
        <p role="status" className="rounded-md bg-surface-2 px-3 py-2 text-sm empty:hidden">{draftStatus}</p>
      </div>

      {note.map((s, i) => (
        <div key={s.heading}>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2">
            <h2 id={`note-h-${i}`} className="text-lg font-semibold">{sectionLabel(s.heading)}</h2>
            {s.edited && !s.stale && (
              <button
                className="inline-flex min-h-11 items-center gap-1 rounded-sm px-2 text-xs font-medium text-muted hover:bg-surface-2 hover:text-fg md:min-h-8"
                onClick={() => reset(s)}
                disabled={busy}
              >
                <RotateCcw size={12} aria-hidden /> Edited · Undo my changes<span className="sr-only"> to {sectionLabel(s.heading)}</span>
              </button>
            )}
          </div>
          {s.stale && (
            <div className="mb-2 rounded-md border border-hilite bg-hilite-soft px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-1 basis-full sm:basis-0">The lesson changed since you edited this section.</span>
                <Button onClick={() => reset(s)} disabled={busy}>Use updated draft</Button>
                <Button variant="ghost" onClick={() => keepMine(s)} disabled={busy}>Keep mine</Button>
              </div>
              <details className="disclose group mt-1">
                <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 font-semibold md:min-h-8 [&::-webkit-details-marker]:hidden">
                  <ChevronRight size={14} aria-hidden className="transition-transform duration-150 group-open:rotate-90" />
                  Show updated draft
                </summary>
                <p className="enter mt-1 whitespace-pre-line rounded-sm bg-surface px-3 py-2">{s.generated || 'The updated draft is blank.'}</p>
              </details>
            </div>
          )}
          <Textarea
            id={textareaId(i)}
            aria-labelledby={`note-h-${i}`}
            className="field-sizing-content min-h-28 text-[17px]"
            value={s.body}
            disabled={busy}
            placeholder={`Nothing for ${sectionLabel(s.heading)} yet. Fill it in on the Lesson tab, or write it here.`}
            onChange={(e) => setText(s, e.target.value)}
          />
        </div>
      ))}

      {progress && (
        <div className="rounded-md border border-line p-3 text-sm">
          <p className="mb-2 font-semibold">Downloading the AI model ({progress.pct}%)</p>
          <div role="progressbar" aria-label="Model download" aria-valuenow={progress.pct} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-surface-2">
            {/* scaleX, not width: the bar moves on the compositor instead of re-laying out every update. */}
            <div className="h-full origin-left bg-ink transition-transform duration-200 ease-linear" style={{ transform: `scaleX(${progress.pct / 100})` }} />
          </div>
          <p className="mt-2 text-xs text-muted">One-time download. It stays on this device. {progress.text}</p>
        </div>
      )}
      {error && <p role="alert" className="rounded-md border border-hilite bg-hilite-soft px-3 py-2 text-sm">{error}</p>}
      <div role="status" className="empty:hidden">
        {kept.length > 0 && (
          <div className="rounded-md border border-hilite bg-hilite-soft px-3 py-2 text-sm">
            <p>
              The AI’s version of {kept.map((k) => sectionLabel(k.heading)).join(', ')} didn’t pass the checks, so {kept.length > 1 ? 'those sections' : 'that section'} kept your draft. Copy it as it is, or polish again{modelId === LOW_MEMORY_MODEL ? ' with a larger model if your device can run one' : ''}.
            </p>
            <ul className="mt-1 space-y-0.5">
              {kept.map((k) => (
                <li key={k.heading}>
                  <button type="button" className="font-semibold underline underline-offset-4" onClick={() => focusSection(k.heading)}>
                    {sectionLabel(k.heading)}
                  </button>
                  : {k.reasons.join('. ')}.
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={polish} disabled={busy || !canPolish || empty}>
            <Sparkles size={16} /> {busy ? 'Polishing…' : 'Polish with AI'}
          </Button>
          {undo && (
            <Button variant="ghost" disabled={busy} onClick={() => (setEdits(undo), setUndo(null))}>
              <Undo2 size={16} /> Undo polish
            </Button>
          )}
        </div>
        {!canPolish && (
          <p className="text-sm text-muted">AI polishing needs a browser with WebGPU (recent Chrome or Edge). You can still edit the draft and copy it.</p>
        )}
        <details className="disclose group text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium md:min-h-9 [&::-webkit-details-marker]:hidden">
            <ChevronRight size={14} aria-hidden className="transition-transform duration-150 group-open:rotate-90" />
            How polishing works
          </summary>
          <div className="enter max-w-prose space-y-1 pb-2 text-muted md:pl-5">
            <p>A model running on this device rewrites each section from the lesson’s facts (or lightly edits your own text). Nothing leaves this device.</p>
            <p>Its output is checked: concept names, activity names, numbers and your sentences must survive, and he/she pronouns are rejected. A section that fails keeps your draft.</p>
            <p>The checks can’t catch a rating attached to the wrong concept, so read the result before copying.</p>
            <p>The review pass asks the model to compare its text with the source and fix anything added, dropped or changed. It is slower.</p>
          </div>
        </details>
        <details className="disclose group text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 font-medium md:min-h-9 [&::-webkit-details-marker]:hidden">
            <ChevronRight size={14} aria-hidden className="transition-transform duration-150 group-open:rotate-90" />
            AI options
            <span className="font-normal text-muted">· {model.short}, review pass {review ? 'on' : 'off'}</span>
          </summary>
          <div className="enter max-w-md space-y-2 pb-2 md:pl-5">
            <div>
              <label htmlFor="ai-model" className="mb-1 block text-xs font-semibold uppercase tracking-[0.06em] text-muted">AI model</label>
              <Select
                id="ai-model"
                aria-describedby="ai-model-hint"
                value={modelId}
                disabled={busy || !canPolish}
                onChange={(e) => (setChosen(e.target.value), setModelId(e.target.value))}
              >
                {MODELS.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </Select>
              <p id="ai-model-hint" className="mt-1 text-xs text-muted">
                {model.name}. Recommended for this device: {MODELS.find((m) => m.id === recommended)?.short ?? MODELS[0].short}.
              </p>
            </div>
            {canPolish && modelId === LOW_MEMORY_MODEL && <p className="text-muted">{LOW_MEMORY_NOTE}</p>}
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-[var(--ink)]"
                checked={review}
                disabled={busy || !canPolish}
                onChange={(e) => (setReview(e.target.checked), setReviewEnabled(e.target.checked))}
              />
              Double-check with a review pass (slower, catches changed or dropped details)
            </label>
          </div>
        </details>
      </div>

      <div className="space-y-2 border-t border-line pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => copy('rich')} disabled={busy || empty}>
              <span aria-hidden className="grid *:col-start-1 *:row-start-1">
                <Copy size={16} className={`swap ${copied === 'rich' ? 'scale-25 opacity-0 blur-[2px]' : ''}`} />
                <Check size={16} className={`swap ${copied === 'rich' ? '' : 'scale-25 opacity-0 blur-[2px]'}`} />
              </span>
              {copied === 'rich' ? 'Copied' : 'Copy note'}
            </Button>
            <Button variant="ghost" onClick={() => copy('plain')} disabled={busy || empty}>
              {copied === 'plain' ? 'Copied' : 'Copy as plain text'}
            </Button>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="size-4 accent-[var(--ink)]"
              checked={lesson.noteWritten}
              disabled={empty && !lesson.noteWritten}
              onChange={(e) => (onChange({ noteWritten: e.target.checked }), setAutoMarked(false))}
            />
            Note written
          </label>
        </div>
        {/* Always mounted; says what Copy did, with a way to take back the "written" mark. */}
        <div role="status" className="empty:hidden">
          {(copied || (autoMarked && lesson.noteWritten)) && (
            <p className="enter flex min-h-11 flex-wrap items-center gap-x-2 text-sm md:min-h-9">
              {copied && <><Check size={14} aria-hidden /> Copied to clipboard</>}
              {autoMarked && lesson.noteWritten && (
                <>
                  {copied && <span aria-hidden>·</span>}
                  Marked as written
                  <span aria-hidden>·</span>
                  <button
                    type="button"
                    className="min-h-11 rounded-sm font-semibold underline underline-offset-4 md:min-h-8"
                    onClick={() => (onChange({ noteWritten: false }), setAutoMarked(false))}
                  >
                    Undo
                  </button>
                </>
              )}
            </p>
          )}
        </div>
      </div>
      {hasNote && (
        <Button variant="ghost" disabled={busy} onClick={() => setConfirmReset(true)}>
          <RotateCcw size={16} /> Reset note
        </Button>
      )}
      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        destructive={false}
        title="Reset this note?"
        description="Your edits and any polished text are removed, and the note is rebuilt from the lesson. The lesson itself is not changed."
        confirmLabel="Reset note"
        onConfirm={() => {
          onChange({ noteEdits: {}, noteWritten: false })
          setUndo(null)
          setKept([])
          setAutoMarked(false)
        }}
      />
    </div>
  )
}
