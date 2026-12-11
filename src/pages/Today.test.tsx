import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { today } from '../lib/ids'
import { migrate } from '../lib/migrate'
import { StoreProvider } from '../store'
import { flushSave } from '../test/helpers'
import { TodayPage } from './Today'

const lesson = (id: string, over: object = {}) => ({
  id, studentId: 's1', projectId: null, date: '2026-10-0' + id.slice(1), startedAt: 1,
  warmup: { name: '', concepts: [], details: '' }, main: { name: 'Board game', concepts: [], details: '' },
  nextPlan: '', privateNotes: '', jots: [], noteEdits: {}, noteWritten: false, ...over,
})

function seed(lessons: object[], extra: object = {}) {
  localStorage.setItem(
    'lesson-notes:v1',
    JSON.stringify(
      migrate({
        version: 2,
        students: [
          { id: 's1', firstName: 'Riley', createdAt: 0 },
          { id: 's2', firstName: 'Juno', createdAt: 0 },
        ],
        projects: [{ id: 'p1', studentId: 's1', name: 'A very long project name that would stretch a grid track if it could', language: '', status: 'active', createdAt: 0 }],
        lessons,
        lastBackup: null,
        ...extra,
      }),
    ),
  )
}

const setup = () =>
  render(
    <StoreProvider>
      <TodayPage />
    </StoreProvider>,
  )

const stored = () => JSON.parse(localStorage.getItem('lesson-notes:v1')!)
const primaries = () => screen.queryAllByRole('button').filter((b) => b.className.includes('bg-ink'))

beforeEach(() => localStorage.clear())

describe('TodayPage', () => {
  it('shows a single Add student action for a new app', () => {
    setup()
    expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument()
    expect(screen.getByText('No lessons yet')).toBeInTheDocument()
    expect(screen.getByText('Add your first student')).toBeInTheDocument()
    expect(primaries()).toHaveLength(1)
    expect(screen.queryByText(/backup/i)).not.toBeInTheDocument()
  })

  it('leads with the lesson in progress today, with Continue as the only primary button', () => {
    seed([lesson('l1', { noteWritten: true }), lesson('l2'), lesson('l3', { date: today(), main: { name: 'Space maze', concepts: [], details: '' } })])
    setup()
    const lead = screen.getByRole('region', { name: 'In progress with Riley' })
    expect(lead).toHaveTextContent('Space maze')
    expect(within(lead).getByRole('button', { name: /Continue lesson/ })).toBeInTheDocument()
    expect(primaries()).toHaveLength(1)
    expect(screen.getByText('1 note to write · 1 lesson in progress')).toBeInTheDocument()
  })

  it('moves on to the new day when the tab comes back after midnight', () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date(2026, 11, 10, 23, 50))
      seed([lesson('l3', { date: '2026-12-10', main: { name: 'Space maze', concepts: [], details: '' } })])
      setup()
      expect(screen.getByRole('region', { name: 'In progress with Riley' })).toBeInTheDocument()
      vi.setSystemTime(new Date(2026, 11, 11, 8, 0))
      act(() => window.dispatchEvent(new Event('focus')))
      expect(screen.queryByRole('region', { name: 'In progress with Riley' })).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('marks in-progress rows separately from older unwritten notes', () => {
    seed([lesson('l2'), lesson('l3', { date: today(), main: { name: 'Space maze', concepts: [], details: '' } })])
    setup()
    const rows = within(screen.getByRole('region', { name: 'Notes to write' })).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('In progress')
    expect(rows[0]).toHaveTextContent('Continue')
    expect(rows[1]).not.toHaveTextContent('In progress')
    expect(rows[1]).toHaveTextContent('Oct 2, 2026')
  })

  it('suggests the student who usually has a lesson on this weekday when nothing is in progress', () => {
    // Juno's lessons all fall on today's weekday (whole weeks back); Riley's more recent one does not.
    const weeksAgo = (n: number) => new Date(Date.now() - n * 7 * 86400000).toLocaleDateString('en-CA')
    const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toLocaleDateString('en-CA')
    seed([
      lesson('l1', { studentId: 's2', date: weeksAgo(1), noteWritten: true }),
      lesson('l2', { studentId: 's2', date: weeksAgo(2), noteWritten: true }),
      lesson('l3', { studentId: 's1', date: daysAgo(1), noteWritten: true }),
    ])
    setup()
    const lead = screen.getByRole('region', { name: 'Up next: Juno' })
    expect(within(lead).getByRole('button', { name: /Start lesson/ })).toBeInTheDocument()
    expect(primaries()).toHaveLength(1)
    expect(screen.getByText('All notes written')).toBeInTheDocument()
  })

  it('makes each student card a quiet Start target', async () => {
    seed([lesson('l1', { noteWritten: true })])
    setup()
    const card = screen.getByRole('button', { name: 'Start lesson with Riley' })
    expect(card.className).not.toContain('bg-ink')
    expect(card).toHaveTextContent('Start')
    await userEvent.click(card)
    await flushSave()
    expect(stored().lessons).toHaveLength(2)
    expect(window.location.hash).toMatch(/^#\/lessons\//)
  })

  it('shrinks the student cards to the screen: the grid track must not size to a long project name', () => {
    seed([lesson('l1')])
    setup()
    const list = screen.getByRole('button', { name: 'Start lesson with Riley' }).closest('ul')!
    expect(list.className).toContain('grid-cols-[minmax(0,1fr)]')
    expect(screen.getByRole('button', { name: 'Start lesson with Riley' }).closest('li')!.className).toContain('min-w-0')
  })

  it('offers Discard on an empty lesson row', async () => {
    seed([lesson('l1', { main: { name: '', concepts: [], details: '' } }), lesson('l2')])
    setup()
    expect(screen.getByText('Empty lesson')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Discard empty lesson with Riley/ }))
    await flushSave()
    expect(stored().lessons.map((l: { id: string }) => l.id)).toEqual(['l2'])
    expect(screen.queryAllByRole('button', { name: /Discard/ })).toHaveLength(0)
  })

  it('reminds you to back up once there are lessons and no backup, without a second primary button', () => {
    seed([lesson('l1'), lesson('l2'), lesson('l3')])
    setup()
    expect(screen.getByRole('status')).toHaveTextContent('you have not made a backup yet')
    // Information, not an action that is overdue: neutral, not highlight yellow.
    expect(screen.getByRole('status').className).not.toMatch(/hilite/)
    const link = screen.getByRole('link', { name: 'Back up now' })
    expect(link).toHaveAttribute('href', '#/settings')
    expect(link.className).not.toContain('bg-ink')
  })

  it('does not remind while there is little data, or after a recent backup', () => {
    seed([lesson('l1'), lesson('l2')])
    const first = setup()
    expect(screen.queryByRole('link', { name: 'Back up now' })).not.toBeInTheDocument()
    first.unmount()

    seed([1, 2, 3, 4, 5].map((n) => lesson(`l${n}`)), { lastBackup: Date.now() - 24 * 60 * 60 * 1000 })
    setup()
    expect(screen.queryByRole('link', { name: 'Back up now' })).not.toBeInTheDocument()
  })

  it('reminds again, naming the date, when the last backup is old', () => {
    seed([1, 2, 3, 4, 5].map((n) => lesson(`l${n}`)), { lastBackup: Date.now() - 30 * 24 * 60 * 60 * 1000 })
    setup()
    expect(screen.getByRole('status')).toHaveTextContent(/Your last backup was/)
  })
})

describe('leaving an empty lesson', () => {
  const open = () => {
    window.location.hash = '#/lessons/l1'
    return render(
      <StoreProvider>
        <App />
      </StoreProvider>,
    )
  }
  const leave = (hash: string) =>
    act(() => {
      window.location.hash = hash
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })

  // As createLesson makes it: dated the day it was started, with the default project (Riley's only active one, p1).
  const fresh = (id: string, over: object = {}) =>
    lesson(id, { date: today(), startedAt: Date.now(), projectId: 'p1', createdProjectId: 'p1', main: { name: '', concepts: [], details: '' }, ...over })

  it('discards it when you navigate away', async () => {
    seed([fresh('l1')])
    open()
    await leave('#/')
    await flushSave()
    expect(stored().lessons).toHaveLength(0)
  })

  it('keeps an empty lesson whose date or project was set on purpose', async () => {
    seed([fresh('l1', { date: '2026-10-06' })])
    open()
    await leave('#/')
    await flushSave()
    expect(stored().lessons).toHaveLength(1)

    localStorage.clear()
    // Created with no project, then given one made from inside the lesson (now the student's only active project).
    seed([fresh('l2', { projectId: 'p1', createdProjectId: null })])
    window.location.hash = '#/lessons/l2'
    render(
      <StoreProvider>
        <App />
      </StoreProvider>,
    )
    await leave('#/')
    await flushSave()
    expect(stored().lessons.map((l: { id: string }) => l.id)).toContain('l2')
  })

  it('keeps a lesson that holds only jots from an older version, and does not offer to discard it', async () => {
    const jotOnly = lesson('l1', { main: { name: '', concepts: [], details: '' }, jots: [{ id: 'j1', at: 1, text: 'asked about clones' }] })
    seed([jotOnly])
    open()
    await leave('#/')
    await flushSave()
    expect(stored().lessons).toHaveLength(1)
    expect(screen.queryByText('Empty lesson')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Discard/ })).not.toBeInTheDocument()
  })

  it('treats a lesson whose id starts with the left one as a different lesson', async () => {
    seed([fresh('l1'), lesson('l10')])
    open()
    await leave('#/lessons/l10')
    await flushSave()
    expect(stored().lessons.map((l: { id: string }) => l.id)).toEqual(['l10'])
  })

  it('keeps it when only switching to the Note tab, or when anything was written', async () => {
    seed([lesson('l1', { main: { name: '', concepts: [], details: '' } })])
    open()
    await leave('#/lessons/l1/note')
    await userEvent.type(screen.getByRole('textbox', { name: 'Plan for next week' }), 'More levels')
    await leave('#/')
    await flushSave()
    expect(stored().lessons).toHaveLength(1)
  })
})
