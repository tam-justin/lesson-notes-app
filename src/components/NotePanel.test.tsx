import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useEffect, useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { concept, lesson as makeLesson, student } from '../test/factories'
import type { Lesson } from '../types'
import { LOW_MEMORY_NOTE, polishSection } from '../lib/llm'
import { NotePanel } from './NotePanel'

vi.mock('../lib/llm', async (orig) => ({
  ...(await orig<typeof import('../lib/llm')>()),
  loadEngine: vi.fn().mockResolvedValue({}),
  polishSection: vi.fn(),
}))

const base = makeLesson({
  warmup: { name: 'Maze', details: '' },
  concepts: [concept('loops', 3, '', 'warmup')],
  privateNotes: 'PRIVATE-TEXT',
})

let latest: Lesson
let setLesson: (l: Lesson) => void

function Harness({ initial = base }: { initial?: Lesson }) {
  const [l, setL] = useState(initial)
  useEffect(() => {
    latest = l
    setLesson = setL
  })
  return <NotePanel student={student()} lesson={l} onChange={(p) => setL((cur) => ({ ...cur, ...p }))} />
}

const box = (name: string) => screen.getByLabelText(name) as HTMLTextAreaElement

let writeText: ReturnType<typeof vi.fn>

beforeEach(() => {
  writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

describe('NotePanel', () => {
  it('shows the generated draft and never the private notes', () => {
    render(<Harness />)
    expect(box('Warmup').value).toContain('Maya worked independently on loops.')
    expect(screen.getByText(/Private notes are not included/)).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('PRIVATE-TEXT')
  })

  it('warns about blank sections but still allows copying', () => {
    render(<Harness />)
    expect(screen.getByText(/Still blank/)).toHaveTextContent('Still blank: Main activity, Plan for next week')
    expect(screen.getByText(/Still blank/)).toHaveAttribute('role', 'status')
    expect(screen.getByRole('button', { name: 'Copy as plain text' })).toBeEnabled()
  })

  it('disables polish, copy and mark-as-written while the whole note is empty, and enables them once there is text', async () => {
    render(<Harness initial={makeLesson()} />)
    expect(screen.getByText(/Nothing to copy yet/)).toHaveAttribute('role', 'status')
    for (const name of [/Copy note/, /Copy as plain text/, /Polish with AI/]) {
      expect(screen.getByRole('button', { name })).toBeDisabled()
    }
    expect(screen.getByRole('checkbox', { name: /Note written/ })).toBeDisabled()

    await userEvent.type(box('Plan for next week'), 'Start levels.')
    expect(screen.getByRole('button', { name: 'Copy as plain text' })).toBeEnabled()
    expect(screen.getByRole('checkbox', { name: /Note written/ })).toBeEnabled()
    expect(screen.getByText(/Still blank/)).toHaveTextContent('Still blank: Warmup, Main activity')
  })

  it('leaves unrated concepts out of the draft and asks for their rating', () => {
    render(<Harness initial={makeLesson({ warmup: { name: 'Maze', details: '' }, concepts: [concept('loops', 3, '', 'warmup'), { id: 'v', name: 'variables', comment: 'kept mixing names', inNote: 'warmup' }, { id: 'e', name: 'events', comment: '' }] })} />)
    expect(box('Warmup').value).toContain('loops')
    expect(box('Warmup').value).not.toContain('variables')
    expect(screen.getByText(/Still blank/)).toHaveTextContent('Rate 1 concept to add it to the note.')
  })

  it('tells you the draft is unchanged and what to try when the model cannot run', async () => {
    Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => null }, configurable: true })
    const { loadEngine } = await import('../lib/llm')
    vi.mocked(loadEngine).mockRejectedValueOnce(new Error('Device lost: out of memory'))
    localStorage.setItem('lesson-notes:model', 'Qwen3-8B-q4f16_1-MLC')
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: /Polish with AI/ }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Your draft is unchanged. Close other tabs and try again, or choose the smaller model in AI options.')
    expect(alert).not.toHaveTextContent('Device lost')
    Reflect.deleteProperty(navigator, 'gpu')
  })

  it('points at the connection, not the device, when the model download fails', async () => {
    const { loadEngine } = await import('../lib/llm')
    Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => null }, configurable: true })
    vi.mocked(loadEngine).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    try {
      render(<Harness />)
      await userEvent.click(screen.getByRole('button', { name: /Polish with AI/ }))
      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('couldn’t be downloaded. Your draft is unchanged. Check your connection')
      expect(alert).not.toHaveTextContent('Close other tabs')
    } finally {
      Reflect.deleteProperty(navigator, 'gpu')
    }
  })

  it('copies the edited text as plain text', async () => {
    render(<Harness />)
    await userEvent.type(box('Plan for next week'), 'Start levels.')
    await userEvent.click(screen.getByRole('button', { name: 'Copy as plain text' }))
    const text = writeText.mock.calls[0][0] as string
    expect(text).toContain('Plan for next week\nStart levels.')
    expect(text).not.toContain('PRIVATE-TEXT')
    expect(await screen.findByRole('button', { name: /Copied/ })).toBeInTheDocument()
  })

  it('has one primary action, Copy note, and Polish is secondary', () => {
    render(<Harness />)
    const copyNote = screen.getByRole('button', { name: 'Copy note' })
    expect(copyNote.className).toContain('bg-ink')
    expect(screen.getByRole('button', { name: /Polish with AI/ }).className).not.toContain('bg-ink')
    expect(screen.getAllByRole('button').filter((b) => b.className.includes('bg-ink'))).toHaveLength(1)
  })

  it('marks the note written when copied, with an Undo', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: 'Copy note' }))
    expect(await screen.findByText(/Marked as written/)).toBeInTheDocument()
    expect(latest.noteWritten).toBe(true)
    expect(screen.getByRole('checkbox', { name: /Note written/ })).toBeChecked()

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(latest.noteWritten).toBe(false)
    expect(screen.queryByText(/Marked as written/)).not.toBeInTheDocument()
  })

  it('does not offer Undo when the note was already marked written', async () => {
    render(<Harness initial={{ ...base, noteWritten: true }} />)
    await userEvent.click(screen.getByRole('button', { name: 'Copy as plain text' }))
    expect(await screen.findByText(/Copied to clipboard/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
    expect(latest.noteWritten).toBe(true)
  })

  it('keeps the model choice and review pass behind AI options, with a summary', () => {
    render(<Harness />)
    const summary = screen.getByText('AI options').closest('summary')!
    expect(summary).toHaveTextContent('Best quality, review pass off')
    expect(summary.closest('details')).not.toHaveAttribute('open')
    expect(screen.getByLabelText('AI model').closest('details')).toBe(summary.closest('details'))
    expect(screen.getByRole('option', { name: 'Smaller, less accurate · 2.5 GB' })).toBeInTheDocument()
  })

  it('picks up main-activity concepts added after the note was first viewed', () => {
    render(<Harness />)
    expect(box('Main activity').value).toBe('')
    setLesson({ ...latest, main: { name: 'Enemies', details: '' }, concepts: [...latest.concepts, concept('lists', 2, '', 'main')] })
    return screen.findByLabelText('Main activity').then((el) => {
      expect((el as HTMLTextAreaElement).value).toContain('needed some support with lists')
    })
  })

  it('keeps a hand edit but flags it when the lesson changes, with a way to take the update', async () => {
    render(<Harness />)
    await userEvent.type(box('Main activity'), 'My own words.')
    expect(screen.getByRole('button', { name: /Undo my changes/ })).toBeInTheDocument()

    setLesson({ ...latest, main: { name: 'Enemies', details: '' }, concepts: [...latest.concepts, concept('lists', 2, '', 'main')] })
    expect(await screen.findByText(/The lesson changed since you edited/)).toBeInTheDocument()
    expect(box('Main activity').value).toBe('My own words.')
    // The updated draft can be read before choosing.
    expect(screen.getByText('Show updated draft').closest('details')).toHaveTextContent('Maya needed some support with lists.')

    await userEvent.click(screen.getByRole('button', { name: 'Use updated draft' }))
    expect(box('Main activity').value).toContain('lists')
    expect(latest.noteEdits).toEqual({})
  })

  it('"Keep mine" dismisses the warning without changing the text', async () => {
    render(<Harness />)
    await userEvent.type(box('Main activity'), 'Mine.')
    setLesson({ ...latest, main: { name: 'X', details: '' } })
    await userEvent.click(await screen.findByRole('button', { name: 'Keep mine' }))
    expect(screen.queryByText(/The lesson changed since you edited/)).not.toBeInTheDocument()
    expect(box('Main activity').value).toBe('Mine.')
  })

  it('typing the generated text back removes the override', async () => {
    render(<Harness />)
    const generated = box('Warmup').value
    await userEvent.type(box('Warmup'), 'x')
    expect(Object.keys(latest.noteEdits)).toEqual(['Warmup'])
    await userEvent.clear(box('Warmup'))
    await userEvent.type(box('Warmup'), generated)
    expect(latest.noteEdits).toEqual({})
  })

  it('offers Reset note only when there is something to reset, and rebuilds from the lesson', async () => {
    render(<Harness />)
    expect(screen.queryByRole('button', { name: /Reset note/ })).not.toBeInTheDocument()

    await userEvent.type(box('Warmup'), ' Extra.')
    await userEvent.click(screen.getByRole('checkbox', { name: /Note written/ }))
    await userEvent.click(screen.getByRole('button', { name: /Reset note/ }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reset note' }))

    expect(latest.noteEdits).toEqual({})
    expect(latest.noteWritten).toBe(false)
    expect(box('Warmup').value).toContain('Maya worked independently on loops.')
    expect(box('Warmup').value).not.toContain('Extra.')
    expect(screen.queryByRole('button', { name: /Reset note/ })).not.toBeInTheDocument()
  })

  it('does not style the reset as destructive, since the lesson is untouched', async () => {
    render(<Harness />)
    await userEvent.type(box('Warmup'), ' Extra.')
    expect(screen.getByRole('button', { name: /Reset note/ }).className).not.toMatch(/text-danger/)
  })

  it('keeps everything when the reset is cancelled', async () => {
    render(<Harness />)
    await userEvent.type(box('Warmup'), ' Extra.')
    await userEvent.click(screen.getByRole('button', { name: /Reset note/ }))
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }))
    expect(box('Warmup').value).toContain('Extra.')
  })

  it('an explicit model choice wins over the default', () => {
    localStorage.setItem('lesson-notes:model', 'Llama-3.1-8B-Instruct-q4f16_1-MLC')
    render(<Harness />)
    expect((screen.getByLabelText('AI model') as HTMLSelectElement).value).toBe('Llama-3.1-8B-Instruct-q4f16_1-MLC')
  })

  it('lets you choose the AI model and remembers it', async () => {
    render(<Harness />)
    const select = screen.getByLabelText('AI model') as HTMLSelectElement
    expect(select.value).toBe('Qwen3-8B-q4f16_1-MLC')
    // disabled without WebGPU in jsdom, so check the stored default and option list instead
    expect([...select.options].map((o) => o.value)).toContain('Llama-3.1-8B-Instruct-q4f16_1-MLC')
  })

  describe('with WebGPU', () => {
    beforeEach(() => {
      Object.defineProperty(navigator, 'gpu', { value: { requestAdapter: async () => null }, configurable: true })
      return () => void Reflect.deleteProperty(navigator, 'gpu')
    })

    it('explains the trade-off only when the low-memory model is selected', async () => {
      localStorage.setItem('lesson-notes:model', 'Qwen2.5-3B-Instruct-q4f16_1-MLC')
      const { unmount } = render(<Harness />)
      expect(await screen.findByText(LOW_MEMORY_NOTE)).toBeInTheDocument()
      unmount()

      localStorage.setItem('lesson-notes:model', 'Qwen3-8B-q4f16_1-MLC')
      render(<Harness />)
      expect(screen.getByLabelText('AI model')).toBeEnabled()
      expect(screen.queryByText(LOW_MEMORY_NOTE)).not.toBeInTheDocument()
    })

    it('polishes the hand-edited text, not the generated draft', async () => {
      vi.mocked(polishSection).mockImplementation(async (_e, input) => ({ text: `polished: ${input.facts.join(' | ')}`, ok: true, problems: [] }))
      render(<Harness />)
      await userEvent.clear(box('Warmup'))
      await userEvent.type(box('Warmup'), 'My own words about the maze.')
      await userEvent.click(screen.getByRole('button', { name: /Polish with AI/ }))
      await vi.waitFor(() => expect(polishSection).toHaveBeenCalled())
      const input = vi.mocked(polishSection).mock.calls[0][1]
      expect(input.draft).toBe('My own words about the maze.')
      expect(input.facts.join(' ')).not.toContain('worked independently on loops')
    })

    it('explains a rejected polish in plain words and links to the section', async () => {
      vi.mocked(polishSection).mockResolvedValue({ text: 'x', ok: false, problems: ['it left out: loops', 'it used gendered pronouns (he); use the student\'s name instead'] })
      render(<Harness />)
      await userEvent.click(screen.getByRole('button', { name: /Polish with AI/ }))
      const link = await screen.findByRole('button', { name: 'Warmup' })
      expect(link.closest('li')).toHaveTextContent('Warmup: It dropped “loops”. It used “he”.')
      await userEvent.click(link)
      expect(document.activeElement).toBe(box('Warmup'))
    })

    it('defaults to the low-memory model when no GPU adapter is available', async () => {
      render(<Harness />)
      const select = screen.getByLabelText('AI model') as HTMLSelectElement
      await vi.waitFor(() => expect(select.value).toBe('Qwen2.5-3B-Instruct-q4f16_1-MLC'))
    })
  })

  it('disables AI polish without WebGPU and explains why', () => {
    render(<Harness />)
    expect(screen.getByRole('button', { name: /Polish with AI/ })).toBeDisabled()
    expect(screen.getByText(/needs a browser with WebGPU/)).toBeInTheDocument()
  })
})
