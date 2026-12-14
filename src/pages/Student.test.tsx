import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from '../lib/migrate'
import { StoreProvider } from '../store'
import { flushSave } from '../test/helpers'
import { StudentPage, type StudentTab } from './Student'

const concept = (name: string, rating: number) => ({ id: name, name, rating, comment: '' })
const lesson = (id: string, projectId: string | null, date: string, main: string) => ({
  id, studentId: 's1', projectId, date, startedAt: 1,
  warmup: { name: '', concepts: [], details: '' },
  main: { name: main, concepts: [concept('loops', 3)], details: '' },
  nextPlan: '', privateNotes: '', jots: [], noteEdits: {}, noteWritten: false,
})

function seed(projects: object[] = [
  { id: 'p1', studentId: 's1', name: 'Tic Tac Toe', language: 'Python', status: 'active', createdAt: 1 },
  { id: 'p2', studentId: 's1', name: 'Quiz App', language: 'Python', status: 'done', createdAt: 2 },
]) {
  localStorage.setItem(
    'lesson-notes:v1',
    JSON.stringify(
      migrate({
        version: 2,
        students: [{ id: 's1', firstName: 'Riley', createdAt: 0 }],
        projects,
        lessons: [lesson('l1', 'p1', '2026-10-01', 'Board game'), lesson('l2', 'p2', '2026-10-02', 'Quiz screen')],
      }),
    ),
  )
}

const page = (tab?: StudentTab) => (
  <StoreProvider>
    <StudentPage id="s1" tab={tab} />
  </StoreProvider>
)
const setup = (tab?: StudentTab) => render(page(tab))

beforeEach(() => seed())

describe('StudentPage', () => {
  it('lists lessons newest first with their project', () => {
    setup()
    const items = screen.getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Quiz screen')
    expect(items[0]).toHaveTextContent('Quiz App')
    expect(items[1]).toHaveTextContent('Board game')
  })

  it('filters the timeline by project', async () => {
    setup()
    await userEvent.selectOptions(screen.getByLabelText('Filter by project'), 'p1')
    expect(screen.getByText('Board game')).toBeInTheDocument()
    expect(screen.queryByText('Quiz screen')).not.toBeInTheDocument()
  })

  it('keeps the filter in the layout but invisible on the Projects tab, so the tab row does not jump', () => {
    const { rerender } = setup()
    const filter = screen.getByLabelText('Filter by project')
    expect(filter.className).not.toContain('invisible')
    rerender(page('projects'))
    expect(screen.getByLabelText('Filter by project', { selector: 'select' }).className).toContain('invisible')
  })

  it('links each view to its own address', () => {
    setup()
    expect(screen.getByRole('link', { name: 'Timeline' })).toHaveAttribute('href', '#/students/s1')
    expect(screen.getByRole('link', { name: 'Concepts' })).toHaveAttribute('href', '#/students/s1/concepts')
    expect(screen.getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '#/students/s1/projects')
    expect(screen.getByRole('link', { name: 'Logins' })).toHaveAttribute('href', '#/students/s1/logins')
  })

  it('saves a login, hides the password until asked, and can delete it', async () => {
    setup('logins')
    expect(screen.getByText('No logins saved')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Add login' }))
    const dialog = screen.getByRole('dialog')
    await userEvent.type(within(dialog).getByLabelText('Site or app'), 'Scratch')
    await userEvent.type(within(dialog).getByLabelText('Username or email'), 'riley7')
    await userEvent.type(within(dialog).getByLabelText('Password'), 'hunter2')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save login' }))

    expect(screen.getByText('riley7')).toBeInTheDocument()
    expect(screen.queryByText('hunter2')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Show Scratch password' }))
    expect(screen.getByText('hunter2')).toBeInTheDocument()

    await flushSave()
    const saved = JSON.parse(localStorage.getItem('lesson-notes:v1')!)
    expect(saved.students[0].logins).toEqual([expect.objectContaining({ site: 'Scratch', username: 'riley7', password: 'hunter2' })])

    await userEvent.click(screen.getByRole('button', { name: 'Delete Scratch' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete login' }))
    expect(screen.getByText('No logins saved')).toBeInTheDocument()
  })

  it('keeps the project filter when switching views', async () => {
    const { rerender } = setup()
    await userEvent.selectOptions(screen.getByLabelText('Filter by project'), 'p1')
    rerender(page('concepts'))
    expect(screen.getByLabelText('Filter by project')).toHaveValue('p1')
  })

  it('marks the current tab and shows the projects with their state', () => {
    const { rerender } = setup()
    expect(screen.getByRole('link', { name: 'Timeline' })).toHaveAttribute('aria-current', 'page')
    rerender(page('projects'))
    expect(screen.getByRole('link', { name: 'Projects' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Timeline' })).not.toHaveAttribute('aria-current')
    expect(screen.getByText(/Python · 1 lesson · In progress/)).toBeInTheDocument()
    expect(screen.getByText(/Python · 1 lesson · Finished/)).toBeInTheDocument()
  })

  it('finishes and reopens a project', async () => {
    setup('projects')
    await userEvent.click(screen.getByRole('button', { name: 'Mark finished' }))
    expect(screen.queryByRole('button', { name: 'Mark finished' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Reopen' })).toHaveLength(2)
  })

  it('asks before deleting a project, and keeps its lessons', async () => {
    const { rerender } = setup('projects')
    await userEvent.click(screen.getByRole('button', { name: 'Delete Quiz App' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Its lessons are kept')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Delete project' }))
    expect(screen.queryByText('Quiz App')).not.toBeInTheDocument()
    rerender(page('timeline'))
    expect(screen.getByText('Quiz screen')).toBeInTheDocument()
  })

  it('offers Add project right away when the student has none', () => {
    seed([])
    setup()
    expect(screen.getByRole('button', { name: /Add project/ })).toBeInTheDocument()
    expect(screen.queryByLabelText('Filter by project')).not.toBeInTheDocument()
  })

  it('shows the concept grid with one labelled cell per rating, in a focusable scroll region', () => {
    setup('concepts')
    expect(screen.getByRole('rowheader', { name: 'loops' })).toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: 'Independent' })).toHaveLength(2)
    expect(screen.getByRole('region', { name: 'Concept ratings' })).toHaveAttribute('tabindex', '0')
  })

  it('keys the grid with the same chips it uses, plus Not rated', () => {
    setup('concepts')
    const key = screen.getByRole('list', { name: 'Rating key' })
    expect(within(key).getAllByRole('listitem').map((li) => li.textContent?.trim())).toEqual([
      'Struggled', 'Needed support', 'Independent', 'Breezed through', 'Not rated',
    ])
  })

  it('keeps a rating in the grid when the same concept is also in the lesson unrated', () => {
    localStorage.setItem(
      'lesson-notes:v1',
      JSON.stringify(
        migrate({
          version: 2,
          students: [{ id: 's1', firstName: 'Riley', createdAt: 0 }],
          lessons: [{
            ...lesson('l1', null, '2026-10-01', 'Board game'),
            warmup: { name: 'Quiz', concepts: [concept('loops', 3)], details: '' },
            main: { name: 'Board game', concepts: [{ id: 'c', name: 'loops', comment: '' }], details: '' },
          }],
        }),
      ),
    )
    setup('concepts')
    expect(screen.queryByRole('img', { name: 'Not rated' })).not.toBeInTheDocument()
  })

  it('shows an unrated concept as Not rated, not as a rating', () => {
    localStorage.setItem(
      'lesson-notes:v1',
      JSON.stringify(
        migrate({
          version: 2,
          students: [{ id: 's1', firstName: 'Riley', createdAt: 0 }],
          lessons: [{ ...lesson('l1', null, '2026-10-01', 'Board game'), main: { name: 'Board game', concepts: [{ id: 'c', name: 'loops', comment: '' }], details: '' } }],
        }),
      ),
    )
    const { rerender } = setup('concepts')
    expect(screen.getByRole('img', { name: 'Not rated' })).toBeInTheDocument()
    rerender(page('timeline'))
    expect(screen.getByText(': Not rated')).toBeInTheDocument()
  })

  it('keeps Delete out of the page actions: it lives in the Edit dialog and asks first', async () => {
    setup()
    expect(screen.queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Edit/ }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete student' }))
    const confirm = screen.getByRole('dialog')
    expect(confirm).toHaveTextContent('Delete Riley?')
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete student' }))
    await flushSave()
    expect(JSON.parse(localStorage.getItem('lesson-notes:v1')!).students).toHaveLength(0)
  })

  it('returns focus to the Edit button when Delete student is cancelled', async () => {
    setup()
    const edit = screen.getByRole('button', { name: /Edit/ })
    await userEvent.click(edit)
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete student' }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(edit).toHaveFocus())
  })

  it('sets the page title to the student name', () => {
    setup()
    expect(document.title).toBe('Riley · Lesson Notes')
  })

  it('says so when the student does not exist', () => {
    render(
      <StoreProvider>
        <StudentPage id="nobody" />
      </StoreProvider>,
    )
    expect(screen.getByText('Student not found')).toBeInTheDocument()
  })
})
