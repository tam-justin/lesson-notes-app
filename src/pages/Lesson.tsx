import { ArrowLeft, Check, Copy, Lock, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ActivitySection } from '../components/ActivitySection'
import { ConceptEditor } from '../components/ConceptEditor'
import { NotePanel } from '../components/NotePanel'
import { NoteSummary } from '../components/NoteSummary'
import { ProjectDialog } from '../components/ProjectDialog'
import { Button, ConfirmDialog, EmptyState, Input, Select, Textarea } from '../components/ui'
import { clock, fmtDate } from '../lib/format'
import { navigate } from '../lib/router'
import { usePageTitle } from '../lib/title'
import { useStore } from '../store'
import type { Lesson } from '../types'

export function LessonPage({ id, view }: { id: string; view: 'capture' | 'note' }) {
  const { data, updateLesson, deleteLesson, addProject, saved } = useStore()
  const lesson = data.lessons.find((l) => l.id === id)
  const student = data.students.find((s) => s.id === lesson?.studentId)
  const [newProject, setNewProject] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [editMeta, setEditMeta] = useState(false)
  usePageTitle(lesson && student ? `${student.firstName} · Lesson ${fmtDate(lesson.date)}${view === 'note' ? ' · Note' : ''}` : 'Lesson')

  if (!lesson || !student)
    return <EmptyState title="Lesson not found" body="It may have been deleted." action={<Button onClick={() => navigate('/')}>Back to Today</Button>} />

  const patch = (p: Partial<Lesson>) => updateLesson(id, p)
  const projects = data.projects.filter((p) => p.studentId === student.id && (p.status === 'active' || p.id === lesson.projectId))
  const earlier = data.lessons
    .filter((l) => l.studentId === student.id && l.id !== id && (l.date < lesson.date || (l.date === lesson.date && l.startedAt < lesson.startedAt)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt)
  const previous = earlier.find((l) => l.nextPlan.trim())
  // Last week's concepts, to repeat with one tap.
  // The latest earlier lesson that has concepts, so one opened by mistake and left empty doesn't hide them.
  const lastWeek = earlier.find((l) => l.concepts.length > 0)?.concepts.map((c) => c.name) ?? []
  const project = data.projects.find((p) => p.id === lesson.projectId)
  const projectLabel = project ? `${project.name}${project.language ? ` (${project.language})` : ''}` : 'No project'

  const usePlan = () => {
    if (!previous) return
    // The plan is free text that can run to several lines; an activity name is one line, so take the first.
    const plan = previous.nextPlan.trim().split(/\r?\n/)[0].trim()
    patch({ main: { ...lesson.main, name: plan[0].toUpperCase() + plan.slice(1) } })
    // The button goes away once used, so put focus on the field it filled.
    requestAnimationFrame(() => document.getElementById('main-activity-name')?.focus())
  }

  const deleteButton = (
    <div className="border-t border-line pt-4">
      <Button variant="danger" onClick={() => setConfirmDelete(true)}>
        <Trash2 size={16} /> Delete lesson
      </Button>
    </div>
  )

  const TABS = [
    { view: 'capture' as const, label: 'Lesson', to: `/lessons/${id}` },
    { view: 'note' as const, label: 'Note', to: `/lessons/${id}/note` },
  ]

  return (
    <>
      <a href={`#/students/${student.id}`} className="mb-1 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-fg md:min-h-0 md:mb-3">
        <ArrowLeft size={14} /> {student.firstName}
      </a>
      <div className="mb-5">
        <h1 tabIndex={-1} className="text-3xl font-bold outline-none">Lesson with {student.firstName}</h1>
        {/* Date and project read as one line; the controls only appear when asked for. */}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted">
          <span>{fmtDate(lesson.date)}</span>
          <span aria-hidden>·</span>
          <span className="min-w-0 [overflow-wrap:anywhere]">{projectLabel}</span>
          <button
            type="button"
            aria-expanded={editMeta}
            aria-controls="lesson-meta"
            aria-label={editMeta ? 'Done editing date and project' : 'Edit date and project'}
            onClick={() => setEditMeta((o) => !o)}
            className="-mx-1 inline-flex min-h-11 items-center gap-1 rounded-sm px-1 font-semibold text-fg underline-offset-4 hover:underline md:min-h-8"
          >
            <Pencil size={13} aria-hidden />
            {editMeta ? 'Done' : 'Edit'}
          </button>
          {/* Every edit saves on its own; the time is there on hover for anyone who wants it. */}
          <span title={`Saved at ${clock(saved.at)}`} className="inline-flex items-center gap-1 sm:ml-auto">
            <Check size={14} aria-hidden /> Saved
          </span>
        </div>
        {editMeta && (
          <div id="lesson-meta" className="enter mt-3 grid grid-cols-[minmax(0,1fr)] gap-2 sm:flex sm:flex-wrap sm:items-end">
            <label className="block min-w-0">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-[0.06em] text-muted">Project</span>
              <Select
                className="sm:w-auto sm:min-w-48 sm:max-w-full"
                value={lesson.projectId ?? ''}
                onChange={(e) => (e.target.value === '__new' ? setNewProject(true) : patch({ projectId: e.target.value || null }))}
              >
                <option value="">No project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}{p.language ? ` (${p.language})` : ''}</option>
                ))}
                <option value="__new">＋ Add project…</option>
              </Select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold uppercase tracking-[0.06em] text-muted">Date</span>
              <Input type="date" value={lesson.date} onChange={(e) => e.target.value && patch({ date: e.target.value })} className="sm:w-auto" />
            </label>
          </div>
        )}
      </div>

      <nav aria-label="Lesson views" className="mb-6 flex items-center gap-1 border-b border-line">
        {TABS.map((t) => (
          <a
            key={t.view}
            href={`#${t.to}`}
            aria-current={view === t.view ? 'page' : undefined}
            className={`-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-4 text-sm font-semibold md:min-h-10 ${view === t.view ? 'border-ink' : 'border-transparent text-muted hover:text-fg'}`}
          >
            {t.label}
            {t.view === 'note' && lesson.noteWritten && <Check size={14} aria-label="Note written" />}
          </a>
        ))}
      </nav>

      {view === 'note' ? (
        <div className="max-w-3xl space-y-8">
          <NotePanel student={student} lesson={lesson} onChange={patch} />
          {lesson.homework.trim() && <HomeworkCopy text={lesson.homework.trim()} />}
          {deleteButton}
        </div>
      ) : (
        <>
          {previous && (
            <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-line bg-surface px-4 py-3 text-sm">
              <p className="min-w-0 flex-1 basis-64">
                <span className="font-semibold">Last plan ({fmtDate(previous.date)}):</span> {previous.nextPlan}
              </p>
              {/* Only while the main activity is unnamed, so it never overwrites what was typed. */}
              {!lesson.main.name.trim() && (
                <Button onClick={usePlan}>Use as main activity</Button>
              )}
            </div>
          )}
          <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
            <div className="space-y-6">
              <ActivitySection
                id="warmup"
                title="Warmup"
                activity={lesson.warmup}
                onChange={(warmup) => patch({ warmup })}
                namePlaceholder="e.g. Fix the broken maze script"
                detailsLabel="How did it go?"
                detailsPlaceholder="Did they struggle or breeze through? Anything notable."
              />
              <ActivitySection
                id="main-activity"
                title="Main activity"
                activity={lesson.main}
                onChange={(main) => patch({ main })}
                namePlaceholder="e.g. Add enemy spawning to the game"
                detailsLabel="Progress and struggles"
                detailsPlaceholder="What progress was made? Which parts were hard?"
              />
              <section aria-labelledby="concepts" aria-describedby="concepts-hint" className="rounded-lg border border-line bg-surface p-5">
                <h2 id="concepts" className="text-xl font-semibold">Concepts</h2>
                <p id="concepts-hint" className="mb-3 text-sm text-muted">
                  For the whole lesson. They’re listed separately on the note form, so they stay out of the note text unless you put one in.
                </p>
                <ConceptEditor concepts={lesson.concepts} lastWeek={lastWeek} onChange={(concepts) => patch({ concepts })} />
              </section>
              <section aria-labelledby="next" className="rounded-lg border border-line bg-surface p-5">
                <h2 id="next" className="mb-3 text-xl font-semibold">Plan for next week</h2>
                <Textarea value={lesson.nextPlan} placeholder="What will we work on next?" aria-labelledby="next" onChange={(e) => patch({ nextPlan: e.target.value })} />
              </section>
              <section aria-labelledby="homework" className="rounded-lg border border-line bg-surface p-5">
                <h2 id="homework" className="text-xl font-semibold">Homework <span className="text-base font-normal text-muted">(optional)</span></h2>
                <p id="homework-hint" className="mb-3 text-sm text-muted">Kept for reference, not added to the note. It goes in the homework box on the note form.</p>
                <Textarea value={lesson.homework} placeholder="What should they do before next week?" aria-labelledby="homework" aria-describedby="homework-hint" onChange={(e) => patch({ homework: e.target.value })} />
              </section>
              <section aria-labelledby="private" className="hatch rounded-lg border border-private-line bg-private-bg p-5 text-private-fg focus-within:ring-2 focus-within:ring-private-fg">
                <h2 id="private" className="flex items-center gap-2 text-xl font-semibold"><Lock size={18} aria-hidden />Private notes</h2>
                <p className="mb-3 text-sm">Private, only you see this. Never copied or exported to the note.</p>
                <Textarea
                  value={lesson.privateNotes}
                  aria-labelledby="private"
                  placeholder="Behavior, handoff notes for another instructor, things to review (optional)"
                  className="!border-private-line-strong !bg-private-bg !text-private-fg placeholder:!text-private-muted focus-visible:!outline-private-fg"
                  onChange={(e) => patch({ privateNotes: e.target.value })}
                />
              </section>
            </div>
            {/* After the form in the DOM and on screen: on phones it follows the form, from lg up it is a sticky rail. */}
            <aside aria-label="Note so far" className="lg:sticky lg:top-6 lg:self-start">
              <NoteSummary student={student} lesson={lesson} />
            </aside>
          </div>
          {/* After everything, including the note summary that follows the form on phones. */}
          <div className="mt-6">{deleteButton}</div>
        </>
      )}

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this lesson?"
        description="The lesson and its note are removed. This can’t be undone."
        confirmLabel="Delete lesson"
        onConfirm={() => {
          deleteLesson(id)
          navigate(`/students/${student.id}`)
        }}
      />
      <ProjectDialog
        open={newProject}
        onOpenChange={setNewProject}
        onSubmit={(v) => {
          patch({ projectId: addProject(student.id, v) })
          setNewProject(false)
        }}
      />
    </>
  )
}

/** Homework has its own box on the note form, so it is shown apart from the note with its own Copy. */
function HomeworkCopy({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setFailed(false)
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1600)
    } catch {
      setFailed(true)
    }
  }
  return (
    <section aria-labelledby="homework-copy" className="rounded-lg border border-line bg-surface p-4">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 id="homework-copy" className="text-lg font-semibold">Homework</h2>
        <Button variant="ghost" onClick={copy}>
          {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
          {copied ? 'Copied' : 'Copy homework'}
        </Button>
      </div>
      <p className="mb-2 text-sm text-muted">Not part of the note. Paste it into the homework box on the note form.</p>
      <p className="whitespace-pre-line">{text}</p>
      {/* Always mounted, so screen readers hear the outcome of Copy. */}
      <div role="status" className="empty:hidden">
        {copied && <p className="mt-2 text-sm">Homework copied to clipboard</p>}
        {failed && <p className="mt-2 text-sm">Copy was blocked by the browser. Select the text and copy it manually.</p>}
      </div>
    </section>
  )
}
