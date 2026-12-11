import { ArrowRight, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Avatar, Button, EmptyState } from '../components/ui'
import { needsBackup } from '../lib/backup'
import { fmtDate } from '../lib/format'
import { today } from '../lib/ids'
import { isEmptyLesson, todayLead } from '../lib/lesson'
import { navigate } from '../lib/router'
import { usePageTitle } from '../lib/title'
import { useStore } from '../store'
import type { Lesson } from '../types'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Home: what to do now. The lesson in progress (or the student most likely next), then notes to write, then everyone. */
export function TodayPage() {
  usePageTitle('Today')
  const { data, createLesson, deleteLesson } = useStore()
  // Re-read the clock when the tab comes back, so a page left open overnight moves on to the new day.
  const [{ now, date }, setClock] = useState(() => ({ now: Date.now(), date: today() }))
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === 'visible') setClock({ now: Date.now(), date: today() })
    }
    document.addEventListener('visibilitychange', onShow)
    window.addEventListener('focus', onShow)
    return () => {
      document.removeEventListener('visibilitychange', onShow)
      window.removeEventListener('focus', onShow)
    }
  }, [])
  const remindBackup = needsBackup(data, now)

  const student = (id: string) => data.students.find((s) => s.id === id)
  const project = (id: string | null) => data.projects.find((p) => p.id === id)?.name
  const activeProjects = (studentId: string) =>
    data.projects.filter((p) => p.studentId === studentId && p.status === 'active').map((p) => p.name).join(', ')
  const start = (studentId: string) => navigate(`/lessons/${createLesson(studentId)}`)

  const pending = data.lessons
    .filter((l) => !l.noteWritten)
    .sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt)
  const live = pending.filter((l) => l.date === date)
  const older = pending.filter((l) => l.date !== date)
  const lead = todayLead(data, date)
  const leadStudent = lead && student(lead.kind === 'continue' ? lead.lesson.studentId : lead.studentId)

  const counts = [
    older.length > 0 && plural(older.length, 'note to write', 'notes to write'),
    live.length > 0 && plural(live.length, 'lesson in progress', 'lessons in progress'),
  ].filter(Boolean)
  const sub = counts.length ? counts.join(' · ') : data.lessons.length ? 'All notes written' : 'No lessons yet'

  const summary = (l: Lesson) =>
    isEmptyLesson(l)
      ? 'Empty lesson'
      : [project(l.projectId), l.main.name || l.warmup.name || 'No activity named yet'].filter(Boolean).join(' · ')

  const row = (l: Lesson, inProgress: boolean) => {
    const s = student(l.studentId)
    const empty = isEmptyLesson(l)
    return (
      <li key={l.id} className="flex items-center hover:bg-surface-2">
        <a href={`#/lessons/${l.id}`} className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3">
          <Avatar name={s?.firstName ?? '?'} size={36} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{s?.firstName ?? 'Unknown student'}</p>
            <p className="truncate text-sm text-muted">{summary(l)}</p>
          </div>
          {inProgress ? (
            <span className="shrink-0 whitespace-nowrap text-sm font-semibold">
              <span className="mr-2 rounded-sm bg-surface-2 px-2 py-0.5 text-xs font-semibold text-muted max-sm:hidden">In progress</span>
              Continue
            </span>
          ) : (
            <span className={`shrink-0 whitespace-nowrap font-mono text-xs text-muted ${empty ? 'max-sm:hidden' : ''}`}>{fmtDate(l.date)}</span>
          )}
          <ArrowRight size={16} className="shrink-0 text-muted" aria-hidden />
        </a>
        {empty && (
          <Button
            variant="ghost"
            className="mr-2 shrink-0 px-2.5 text-muted"
            aria-label={`Discard empty lesson with ${s?.firstName ?? 'unknown student'}, ${fmtDate(l.date)}`}
            onClick={() => deleteLesson(l.id)}
          >
            Discard
          </Button>
        )}
      </li>
    )
  }

  return (
    <>
      <div className="mb-6">
        {/* tabIndex -1: focus lands here after a route change (lib/router.ts). */}
        <h1 tabIndex={-1} className="text-3xl font-bold outline-none">Today</h1>
        <p className="mt-1 text-muted">{sub}</p>
      </div>

      {lead && leadStudent ? (
        <section aria-labelledby="lead" className="mb-8 flex flex-wrap items-center gap-4 rounded-lg border border-line bg-surface p-5">
          <Avatar name={leadStudent.firstName} size={48} />
          <div className="min-w-0 flex-1 basis-48">
            <h2 id="lead" className="text-xl font-semibold">
              {lead.kind === 'continue' ? `In progress with ${leadStudent.firstName}` : `Up next: ${leadStudent.firstName}`}
            </h2>
            <p className="truncate text-sm text-muted">
              {lead.kind === 'continue' ? summary(lead.lesson) : activeProjects(leadStudent.id) || 'No active project'}
            </p>
          </div>
          {lead.kind === 'continue' ? (
            <Button variant="primary" className="max-sm:w-full" onClick={() => navigate(`/lessons/${lead.lesson.id}`)}>
              Continue lesson <ArrowRight size={16} aria-hidden />
            </Button>
          ) : (
            <Button variant="primary" className="max-sm:w-full" onClick={() => start(leadStudent.id)}>
              <Plus size={16} aria-hidden /> Start lesson
            </Button>
          )}
        </section>
      ) : (
        data.students.length === 0 && (
          <div className="mb-8">
            <EmptyState
              title="Add your first student"
              body="Their lessons, projects and concept progress will show up here."
              action={<Button variant="primary" onClick={() => navigate('/students')}><Plus size={16} />Add student</Button>}
            />
          </div>
        )
      )}

      {remindBackup && (
        <div role="status" className="mb-8 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface-2 px-4 py-3 text-sm">
          <span className="flex-1 basis-60">
            {data.lastBackup === null
              ? 'Your notes are saved only in this browser, and you have not made a backup yet.'
              : `Your last backup was ${fmtDate(new Date(data.lastBackup).toLocaleDateString('en-CA'))}.`}
          </span>
          <a href="#/settings" className="inline-flex h-11 items-center rounded-md border border-line bg-surface px-3.5 font-semibold hover:bg-surface-2 md:h-10">
            Back up now
          </a>
        </div>
      )}

      {data.lessons.length > 0 && (
        <section aria-labelledby="pending" className="mb-10">
          <h2 id="pending" className="mb-3 text-xl font-semibold">Notes to write</h2>
          {pending.length === 0 ? (
            <p className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-muted">All caught up. Every lesson has its note.</p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
              {live.map((l) => row(l, true))}
              {older.map((l) => row(l, false))}
            </ul>
          )}
        </section>
      )}

      {data.students.length > 0 && (
        <section aria-labelledby="students">
          <h2 id="students" className="mb-3 text-xl font-semibold">Students</h2>
          {/* minmax(0,1fr): a plain 1fr track grows to its content, so one long project name pushed the page wider than the screen. */}
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.students.map((s) => (
              <li key={s.id} className="min-w-0">
                {/* The whole card starts a lesson; the student's page is one tap away in Students. */}
                <button
                  type="button"
                  onClick={() => start(s.id)}
                  aria-label={`Start lesson with ${s.firstName}`}
                  className="group flex w-full min-w-0 items-center gap-3 rounded-lg border border-line bg-surface p-3 text-left transition-[color,background-color,border-color,scale] duration-150 ease-(--ease-out) hover:bg-surface-2 motion-safe:active:scale-[0.985]"
                >
                  <Avatar name={s.firstName} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{s.firstName}</span>
                    <span className="block truncate text-sm text-muted">{activeProjects(s.id) || 'No active project'}</span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-muted group-hover:text-fg">
                    <Plus size={14} aria-hidden /> Start
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
