import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
  it('keeps lesson concepts out of the parent note until one is put into a section', async () => {
    renderLesson()
    const summary = screen.getByRole('region', { name: 'Parent note' })
    expect(within(summary).getAllByText('Nothing yet')).toHaveLength(3)

    const concepts = screen.getByRole('region', { name: 'Concepts' })
    await userEvent.type(within(concepts).getByPlaceholderText(/Add a concept/), 'for loops{Enter}')
    await userEvent.click(within(concepts).getByRole('radio', { name: /Needed support/ }))
    expect(summary).not.toHaveTextContent('for loops')

    await userEvent.selectOptions(within(concepts).getByRole('combobox', { name: 'Write for loops into the note' }), 'main')
    expect(summary).toHaveTextContent('Maya needed some support with for loops.')
  })

  it('keeps homework on the lesson, out of the note, with its own Copy on the Note tab', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    const { unmount } = renderLesson()
    await userEvent.type(screen.getByRole('textbox', { name: /Homework/ }), 'Finish level 2')
    expect(screen.getByRole('region', { name: 'Parent note' })).not.toHaveTextContent('level 2')
    await flushSave()
    unmount()

    renderLesson('note')
    for (const box of screen.getAllByRole('textbox')) expect(box).not.toHaveValue(expect.stringContaining('level 2'))
    const hw = screen.getByRole('region', { name: 'Homework' })
    expect(hw).toHaveTextContent('Finish level 2')
    await userEvent.click(within(hw).getByRole('button', { name: /Copy homework/ }))
    expect(writeText).toHaveBeenCalledWith('Finish level 2')
  })

  it('has no quick-jot UI; old jots appear in Private notes, never in the parent note', async () => {
    const stored = JSON.parse(localStorage.getItem('lesson-notes:v1')!)
    stored.lessons[0].privateNotes = 'Tired today.'
    stored.lessons[0].jots = [{ id: 'j2', at: 2, text: 'asked about clones' }, { id: 'j1', at: 1, text: 'old jot text' }]
    localStorage.setItem('lesson-notes:v1', JSON.stringify(stored))
    renderLesson()
    expect(screen.queryByRole('textbox', { name: /jot/i })).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /Private notes/i })).toHaveValue(
      'Tired today.\n\nQuick jots:\n- old jot text\n- asked about clones',
    )
    expect(screen.getByRole('region', { name: /Parent note/i })).not.toHaveTextContent('old jot text')
    await userEvent.type(screen.getByRole('textbox', { name: 'Plan for next week' }), 'x')
    await flushSave()
    // Moved, not copied: a later load does not add them again.
    const saved = JSON.parse(localStorage.getItem('lesson-notes:v1')!).lessons[0]
    expect(saved.jots).toEqual([])
    expect(saved.privateNotes.match(/old jot text/g)).toHaveLength(1)
  })

  it('puts the parent note after the form, and Delete lesson after everything', () => {
    renderLesson()
    const form = screen.getByRole('region', { name: 'Private notes' })
    const summary = screen.getByRole('region', { name: 'Parent note' })
    const del = screen.getByRole('button', { name: /Delete lesson/ })
    expect(form.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(summary.compareDocumentPosition(del) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows date, project and a quiet Saved on one line, with the controls behind Edit', async () => {
    renderLesson()
    expect(screen.queryByLabelText('Project')).not.toBeInTheDocument()
    expect(screen.getByText('Maze (Scratch)')).toBeInTheDocument()
    expect(screen.getByText('Saved')).toHaveAttribute('title', expect.stringMatching(/^Saved at /))
    expect(screen.queryByText(/stored on this device/i)).not.toBeInTheDocument()

    const edit = screen.getByRole('button', { name: 'Edit date and project' })
    expect(edit).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(edit)
    expect(screen.getByRole('button', { name: 'Done editing date and project' })).toHaveAttribute('aria-expanded', 'true')
    // Each control is named by its visible label alone.
    expect(screen.getByRole('combobox', { name: 'Project' })).toBeInTheDocument()
    expect(screen.getByLabelText('Date')).toHaveValue('2026-10-02')
  })

  it('lets you pick between the student’s projects', async () => {
    renderLesson()
    await userEvent.click(screen.getByRole('button', { name: 'Edit date and project' }))
    const select = screen.getByLabelText('Project') as HTMLSelectElement
    expect(select.value).toBe('p1')
    await userEvent.selectOptions(select, 'p2')
    expect(select.value).toBe('p2')
    await flushSave()
    expect(JSON.parse(localStorage.getItem('lesson-notes:v1')!).lessons[0].projectId).toBe('p2')
  })

  it('adds a new project from the lesson and selects it', async () => {
    renderLesson()
    await userEvent.click(screen.getByRole('button', { name: 'Edit date and project' }))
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

  describe('with an earlier lesson', () => {
    beforeEach(() => {
      const stored = JSON.parse(localStorage.getItem('lesson-notes:v1')!)
      stored.lessons.push({
        ...stored.lessons[0],
        id: 'l0', date: '2026-09-25',
        warmup: { name: 'Quiz', details: '' },
        main: { name: 'Maze', details: '' },
        concepts: [{ id: 'c1', name: 'variables', rating: 3, comment: '' }, { id: 'c2', name: 'loops', rating: 2, comment: '' }],
        nextPlan: 'add a second level',
      })
      localStorage.setItem('lesson-notes:v1', JSON.stringify(stored))
    })

    it('fills the main activity from last plan, then hides the button', async () => {
      renderLesson()
      expect(screen.getByText(/add a second level/)).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: 'Use as main activity' }))
      const main = screen.getByRole('region', { name: 'Main activity' })
      const name = within(main).getByLabelText('Activity')
      expect(name).toHaveValue('Add a second level')
      await waitFor(() => expect(name).toHaveFocus())
      expect(screen.queryByRole('button', { name: 'Use as main activity' })).not.toBeInTheDocument()
    })

    it('takes last week’s chips from the latest lesson with concepts, skipping an empty one', () => {
      const stored = JSON.parse(localStorage.getItem('lesson-notes:v1')!)
      const l0 = stored.lessons.find((l: { id: string }) => l.id === 'l0')
      stored.lessons.push({
        ...l0, id: 'lx', date: '2026-09-28', nextPlan: '',
        warmup: { name: '', details: '' }, main: { name: '', details: '' }, concepts: [],
      })
      localStorage.setItem('lesson-notes:v1', JSON.stringify(stored))
      renderLesson()
      expect(screen.getByRole('button', { name: 'Add loops' })).toBeInTheDocument()
    })

    it('uses only the first line of a multi-line plan as the activity name', async () => {
      const stored = JSON.parse(localStorage.getItem('lesson-notes:v1')!)
      stored.lessons.find((l: { id: string }) => l.id === 'l0').nextPlan = 'add a second level\nfix the scoring bug'
      localStorage.setItem('lesson-notes:v1', JSON.stringify(stored))
      renderLesson()
      await userEvent.click(screen.getByRole('button', { name: 'Use as main activity' }))
      const main = screen.getByRole('region', { name: 'Main activity' })
      expect(within(main).getByLabelText('Activity')).toHaveValue('Add a second level')
    })

    it('offers last week’s concepts, added unrated', async () => {
      renderLesson()
      const concepts = screen.getByRole('region', { name: 'Concepts' })
      await userEvent.click(within(concepts).getByRole('button', { name: 'Add loops' }))
      expect(within(concepts).getByText('Not rated yet')).toBeInTheDocument()
      expect(within(concepts).getByRole('button', { name: 'Add variables' })).toBeInTheDocument()
    })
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
