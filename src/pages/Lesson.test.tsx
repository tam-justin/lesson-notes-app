import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { migrate } from '../lib/migrate'
import { StoreProvider } from '../store'
import { flushSave } from '../test/helpers'
import { LessonPage } from './Lesson'

const seed = () =>
  localStorage.setItem(
    'lesson-notes:v1',
    JSON.stringify(
      migrate({
        version: 2,
        students: [{ id: 's1', firstName: 'Maya', createdAt: 0 }],
        projects: [
          { id: 'p1', studentId: 's1', name: 'Maze', language: 'Scratch', status: 'active', createdAt: 0 },
          { id: 'p2', studentId: 's1', name: 'Chatbot', language: 'Python', status: 'active', createdAt: 1 },
        ],
        lessons: [
          {
            id: 'l1', studentId: 's1', projectId: 'p1', date: '2026-10-02', startedAt: 0,
            warmup: { name: '', concepts: [], details: '' },
            main: { name: '', concepts: [], details: '' },
            nextPlan: '', privateNotes: '', jots: [], noteEdits: {}, noteWritten: false,
          },
        ],
      }),
    ),
  )

const renderLesson = (view: 'capture' | 'note' = 'capture') =>
  render(
    <StoreProvider>
      <LessonPage id="l1" view={view} />
    </StoreProvider>,
  )

beforeEach(() => {
  seed()
  // The page lives at its own route; elsewhere, leaving an empty lesson discards it.
  window.location.hash = '#/lessons/l1'
})

describe('LessonPage', () => {
  it('shows the parent note on the lesson page and updates it as main-activity concepts are added', async () => {
    renderLesson()
    const summary = screen.getByRole('region', { name: 'Parent note' })
    expect(within(summary).getAllByText('Nothing yet')).toHaveLength(3)

    const main = screen.getByRole('region', { name: 'Main activity' })
    await userEvent.type(within(main).getByPlaceholderText(/Add a concept/), 'for loops{Enter}')
    await userEvent.click(within(main).getByRole('radio', { name: /Needed support/ }))

    expect(summary).toHaveTextContent('Maya needed some support with for loops.')
  })

  it('shows no quick-jot UI, even for a lesson that has old jots, and keeps them in the data', async () => {
    const stored = JSON.parse(localStorage.getItem('lesson-notes:v1')!)
    stored.lessons[0].jots = [{ id: 'j1', at: 1, text: 'old jot text' }]
    localStorage.setItem('lesson-notes:v1', JSON.stringify(stored))
    renderLesson()
    expect(screen.queryByText('old jot text')).not.toBeInTheDocument()
    expect(screen.queryByText(/jot/i)).not.toBeInTheDocument()
    await userEvent.type(screen.getByRole('textbox', { name: 'Plan for next week' }), 'x')
    await flushSave()
    expect(JSON.parse(localStorage.getItem('lesson-notes:v1')!).lessons[0].jots).toHaveLength(1)
  })

  it('puts the parent note after the form, and Delete lesson after everything', () => {
    renderLesson()
    const form = screen.getByRole('region', { name: 'Private notes' })
    const summary = screen.getByRole('region', { name: 'Parent note' })
    const del = screen.getByRole('button', { name: /Delete lesson/ })
    expect(form.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(summary.compareDocumentPosition(del) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('lets you pick between the student’s projects', async () => {
    renderLesson()
    const select = screen.getByLabelText('Project') as HTMLSelectElement
    expect(select.value).toBe('p1')
    await userEvent.selectOptions(select, 'p2')
    expect(select.value).toBe('p2')
    await flushSave()
    expect(JSON.parse(localStorage.getItem('lesson-notes:v1')!).lessons[0].projectId).toBe('p2')
  })

  it('adds a new project from the lesson and selects it', async () => {
    renderLesson()
    await userEvent.selectOptions(screen.getByLabelText('Project'), '__new')
    await userEvent.type(screen.getByLabelText('Project name'), 'Platformer')
    await userEvent.click(screen.getByRole('button', { name: 'Add project' }))
    const select = screen.getByLabelText('Project') as HTMLSelectElement
    expect(select.selectedOptions[0].textContent).toBe('Platformer')
  })

  it('asks for confirmation in the app before deleting a lesson', async () => {
    renderLesson()
    await userEvent.click(screen.getByRole('button', { name: /Delete lesson/ }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Delete this lesson?')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await flushSave()
    expect(JSON.parse(localStorage.getItem('lesson-notes:v1')!).lessons).toHaveLength(1)
    await userEvent.click(screen.getByRole('button', { name: /Delete lesson/ }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete lesson' }))
    await flushSave()
    expect(JSON.parse(localStorage.getItem('lesson-notes:v1')!).lessons).toHaveLength(0)
  })

  it('sets the browser title to the student, lesson date and tab', () => {
    const { unmount } = renderLesson()
    expect(document.title).toMatch(/^Maya · Lesson .* · Lesson Notes$/)
    expect(document.title).not.toContain('Note ·')
    unmount()
    renderLesson('note')
    expect(document.title).toMatch(/^Maya · Lesson .* · Note · Lesson Notes$/)
  })

  it('renders the full note editor on the Note tab', async () => {
    renderLesson('note')
    expect(screen.getByLabelText('Warmup')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Note/ })).toHaveAttribute('aria-current', 'page')
  })
})
