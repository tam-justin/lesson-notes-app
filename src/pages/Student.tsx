import { Pencil, Plus, Trash2 } from 'lucide-react'
import { Logins } from '../components/Logins'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ProjectDialog } from '../components/ProjectDialog'
import { Glyph, RatingChip } from '../components/Rating'
import { Avatar, Button, ConfirmDialog, Dialog, EmptyState, PageHeader, Select } from '../components/ui'
import { fmtDate } from '../lib/format'
import { navigate } from '../lib/router'
import { usePageTitle } from '../lib/title'
import { useStore } from '../store'
import { RATING_LABELS, type Project, type Rating } from '../types'
import { StudentForm } from './Students'

export type StudentTab = 'timeline' | 'concepts' | 'projects' | 'logins'

const TABS: { tab: StudentTab; label: string; suffix: string }[] = [
  { tab: 'timeline', label: 'Timeline', suffix: '' },
  { tab: 'concepts', label: 'Concepts', suffix: '/concepts' },
  { tab: 'projects', label: 'Projects', suffix: '/projects' },
  { tab: 'logins', label: 'Logins', suffix: '/logins' },
]

/** Whether a horizontal scroller has more content past its right edge, for the fade cue. */
// A callback ref, so it subscribes once when the scroller mounts instead of on every render. Observing the table
// as well catches rows or columns that change its width without resizing the scroller.
function useMoreToRight<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null)
  const [more, setMore] = useState(false)
  useEffect(() => {
    if (!el) return
    const check = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 1)
    check()
    el.addEventListener('scroll', check, { passive: true })
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check)
    ro?.observe(el)
    if (el.firstElementChild) ro?.observe(el.firstElementChild)
    return () => {
      el.removeEventListener('scroll', check)
      ro?.disconnect()
    }
  }, [el])
  return { ref: setEl, more }
}

export function StudentPage({ id, tab = 'timeline' }: { id: string; tab?: StudentTab }) {
  const { data, updateStudent, deleteStudent, addProject, updateProject, deleteProject, createLesson } = useStore()
  const student = data.students.find((s) => s.id === id)
  usePageTitle(student?.firstName ?? 'Student')
  const [filter, setFilter] = useState('')
  const [edit, setEdit] = useState(false)
  const editButton = useRef<HTMLButtonElement>(null)
  const [del, setDel] = useState(false)
  const { ref: scrollerRef, more: moreToRight } = useMoreToRight<HTMLDivElement>()
  const [projectDialog, setProjectDialog] = useState<{ project?: Project } | null>(null)
  const [projectToDelete, setProjectToDelete] = useState<Project | null>(null)

  const projects = useMemo(() => data.projects.filter((p) => p.studentId === id), [data.projects, id])
  const projectName = (pid: string | null) => projects.find((p) => p.id === pid)?.name

  const allLessons = useMemo(
    () => data.lessons.filter((l) => l.studentId === id).sort((a, b) => a.date.localeCompare(b.date) || a.startedAt - b.startedAt),
    [data.lessons, id],
  )
  const lessons = filter ? allLessons.filter((l) => l.projectId === filter) : allLessons

  const grid = useMemo(() => {
    const recent = lessons.slice(-6)
    // null: not covered that lesson. 0: covered but not rated yet.
    const rows = new Map<string, { name: string; cells: (Rating | 0 | null)[] }>()
    recent.forEach((l, i) => {
      for (const c of l.concepts) {
        const k = c.name.trim().toLowerCase()
        const row = rows.get(k) ?? { name: c.name, cells: recent.map(() => null) }
        // An unrated duplicate must not hide a rating from another entry of the same name.
        row.cells[i] = c.rating ?? row.cells[i] ?? 0
        rows.set(k, row)
      }
    })
    return { recent, rows: [...rows.values()] }
  }, [lessons])

  if (!student) return <EmptyState title="Student not found" body="They may have been deleted." action={<Button onClick={() => navigate('/students')}>Back to students</Button>} />

  const active = projects.filter((p) => p.status === 'active')

  return (
    <>
      <div className="mb-6 flex items-center gap-4">
        <Avatar name={student.firstName} size={56} />
        <div className="flex-1">
          <PageHeader title={student.firstName} sub={active.map((p) => p.name).join(', ') || 'No active project'} />
        </div>
      </div>
      <div className="-mt-4 mb-6 flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => navigate(`/lessons/${createLesson(id)}`)}><Plus size={16} />New lesson</Button>
        {projects.length === 0 && <Button onClick={() => setProjectDialog({})}><Plus size={16} />Add project</Button>}
        <Button ref={editButton} onClick={() => setEdit(true)}><Pencil size={16} />Edit</Button>
      </div>

      <div className="mb-4 flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-line">
        <nav aria-label="Student views" className="flex gap-1">
          {TABS.map((t) => (
            <a
              key={t.tab}
              href={`#/students/${id}${t.suffix}`}
              aria-current={tab === t.tab ? 'page' : undefined}
              className={`-mb-px inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-semibold md:min-h-10 ${tab === t.tab ? 'border-ink' : 'border-transparent text-muted hover:text-fg'}`}
            >
              {t.label}
            </a>
          ))}
        </nav>
        {/* Kept in the layout (just invisible) on the Projects tab, so the row does not change height between tabs. */}
        {projects.length > 0 && (
          <Select
            aria-label="Filter by project"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className={`mb-1 w-auto max-w-full ${tab === 'projects' || tab === 'logins' ? 'invisible' : ''}`}
          >
            <option value="">All projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        )}
      </div>

      {tab === 'logins' ? (
        <Logins student={student} onChange={(logins) => updateStudent(id, { logins })} />
      ) : tab === 'projects' ? (
        <>
          <div className="mb-3">
            <Button onClick={() => setProjectDialog({})}><Plus size={16} />Add project</Button>
          </div>
          {projects.length === 0 ? (
            <EmptyState title="No projects yet" body={`Add what ${student.firstName} is building, like a game in Scratch or a Python app. You can pick one on each lesson.`} />
          ) : (
            <ul className="space-y-2">
              {projects.map((p) => {
                const count = allLessons.filter((l) => l.projectId === p.id).length
                return (
                  <li key={p.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface p-4">
                    {/* min-w-full on phones puts the buttons on their own row instead of squeezing the name. */}
                    <div className="min-w-full flex-1 sm:min-w-0">
                      <p className="font-semibold">{p.name}</p>
                      <p className="text-sm text-muted">
                        {[p.language, `${count} ${count === 1 ? 'lesson' : 'lessons'}`, p.status === 'done' ? 'Finished' : 'In progress'].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <Button onClick={() => setProjectDialog({ project: p })}>Edit</Button>
                    <Button onClick={() => updateProject(p.id, { status: p.status === 'done' ? 'active' : 'done' })}>
                      {p.status === 'done' ? 'Reopen' : 'Mark finished'}
                    </Button>
                    <Button
                      variant="danger"
                      aria-label={`Delete ${p.name}`}
                      onClick={() => setProjectToDelete(p)}
                    >
                      <Trash2 size={16} />
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      ) : lessons.length === 0 ? (
        <EmptyState title={`No lessons yet for ${student.firstName}`} body="Start a lesson to begin tracking progress." />
      ) : tab === 'timeline' ? (
        <ol className="space-y-3">
          {[...lessons].reverse().map((l) => (
            <li key={l.id}>
              <a href={`#/lessons/${l.id}`} className="block rounded-lg border border-line bg-surface p-4 hover:bg-surface-2">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-muted">{fmtDate(l.date)}{projectName(l.projectId) ? ` · ${projectName(l.projectId)}` : ''}</span>
                  <span className={`rounded-sm border px-2 py-0.5 text-xs font-semibold ${l.noteWritten ? 'border-transparent bg-surface-2 text-muted' : 'border-hilite bg-hilite-soft'}`}>
                    {l.noteWritten ? 'Note written' : 'Note to write'}
                  </span>
                </div>
                <p className="font-semibold">{l.main.name || 'Untitled main activity'}</p>
                {l.warmup.name && <p className="text-sm text-muted">Warm-up: {l.warmup.name}</p>}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {l.concepts.map((c) => (
                    <span key={c.id} className="inline-flex items-center gap-1.5 rounded-sm border border-line px-1.5 py-0.5 text-xs">
                      <Glyph rating={c.rating} />{c.name}
                      <span className="sr-only">: {c.rating ? RATING_LABELS[c.rating] : 'Not rated'}</span>
                    </span>
                  ))}
                </div>
              </a>
            </li>
          ))}
        </ol>
      ) : grid.rows.length === 0 ? (
        <EmptyState title="No concepts yet" body="Tag concepts during a lesson to see progress build over time." />
      ) : (
        <div className="relative rounded-lg border border-line bg-surface">
          {/* Focusable so keyboard users can scroll it; the fade at the end edge says there is more. */}
          <div
            ref={scrollerRef}
            tabIndex={0}
            role="region"
            aria-label="Concept ratings"
            className="overflow-x-auto rounded-t-lg"
            style={moreToRight ? { maskImage: 'linear-gradient(to right, #000 calc(100% - 2.5rem), transparent)' } : undefined}
          >
          <table className="w-full text-sm">
            <caption className="sr-only">Concept ratings over the last {grid.recent.length} lessons</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs uppercase tracking-[0.06em] text-muted">
                <th className="px-3 py-2 font-semibold sm:px-4">Concept</th>
                {grid.recent.map((l) => <th key={l.id} className="px-1 py-2 text-center font-mono font-normal sm:px-2">{fmtDate(l.date).replace(/, \d{4}$/, '')}</th>)}
              </tr>
            </thead>
            <tbody>
              {grid.rows.map((r) => (
                <tr key={r.name} className="border-b border-line last:border-0">
                  <th scope="row" className="sticky left-0 min-w-24 bg-surface px-3 py-2 text-left font-medium [overflow-wrap:anywhere] sm:px-4">{r.name}</th>
                  {r.cells.map((c, i) => (
                    <td key={i} className="px-1 py-2 text-center sm:px-2">
                      {c ? (
                        <RatingChip rating={c} compact />
                      ) : c === 0 ? (
                        <span role="img" aria-label="Not rated" title="Not rated" className="inline-grid size-7 place-items-center"><Glyph /></span>
                      ) : (
                        <span className="text-muted" aria-label="Not covered">–</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          {/* The same chips as the grid, so the legend reads as a key rather than a sentence. */}
          <ul aria-label="Rating key" className="flex flex-wrap items-center gap-1.5 border-t border-line px-3 py-2 sm:px-4">
            {([1, 2, 3, 4] as Rating[]).map((r) => (
              <li key={r}><RatingChip rating={r} /></li>
            ))}
            <li className="inline-flex items-center gap-1.5 text-xs text-muted"><Glyph /> Not rated</li>
          </ul>
        </div>
      )}

      <Dialog open={edit} onOpenChange={setEdit} title="Edit student">
        <StudentForm
          initial={student}
          submitLabel="Save"
          onSubmit={(v) => {
            updateStudent(id, v)
            setEdit(false)
          }}
        />
        {/* Kept out of the page's main actions, next to the other changes to the student. */}
        <div className="mt-5 border-t border-line pt-4">
          <Button
            variant="danger"
            className="w-full"
            onClick={() => {
              setEdit(false)
              setDel(true)
            }}
          >
            <Trash2 size={16} />Delete student
          </Button>
        </div>
      </Dialog>
      <ProjectDialog
        open={projectDialog !== null}
        onOpenChange={(o) => !o && setProjectDialog(null)}
        initial={projectDialog?.project}
        onSubmit={(v) => {
          if (projectDialog?.project) updateProject(projectDialog.project.id, v)
          else addProject(id, v)
          setProjectDialog(null)
        }}
      />
      <ConfirmDialog
        open={projectToDelete !== null}
        onOpenChange={(o) => !o && setProjectToDelete(null)}
        title={`Delete “${projectToDelete?.name ?? ''}”?`}
        description="Its lessons are kept but will have no project."
        confirmLabel="Delete project"
        onConfirm={() => {
          if (!projectToDelete) return
          deleteProject(projectToDelete.id)
          if (filter === projectToDelete.id) setFilter('')
        }}
      />
      <ConfirmDialog
        open={del}
        onOpenChange={setDel}
        // Opened from inside the Edit dialog, which has closed by then; Cancel returns to the page's Edit button.
        returnFocus={editButton}
        title={`Delete ${student.firstName}?`}
        description={`This also deletes ${allLessons.length} lesson${allLessons.length === 1 ? '' : 's'} and ${projects.length} project${projects.length === 1 ? '' : 's'}. This can’t be undone.`}
        confirmLabel="Delete student"
        onConfirm={() => {
          deleteStudent(id)
          navigate('/students')
        }}
      />
    </>
  )
}
