import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { StoreProvider } from '../store'
import type { ConceptEntry } from '../types'
import { ConceptEditor } from './ConceptEditor'

function Harness({ onChange, lastWeek }: { onChange?: (c: ConceptEntry[]) => void; lastWeek?: string[] }) {
  const [c, setC] = useState<ConceptEntry[]>([])
  return (
    <StoreProvider>
      <ConceptEditor concepts={c} lastWeek={lastWeek} onChange={(n) => (setC(n), onChange?.(n))} />
    </StoreProvider>
  )
}

describe('ConceptEditor', () => {
  it('adds a concept on Enter, unrated until a rating is picked', async () => {
    let latest: ConceptEntry[] = []
    render(<Harness onChange={(c) => (latest = c)} />)
    await userEvent.type(screen.getByLabelText('Concepts'), 'for loops{Enter}')
    expect(screen.getByText('for loops')).toBeInTheDocument()
    expect(screen.getByText('Not rated yet')).toBeInTheDocument()
    for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked()
    expect(latest[0].rating).toBeUndefined()
    // The group still has a tab stop with nothing checked.
    expect(screen.getByRole('radio', { name: /Struggled/ })).toHaveAttribute('tabindex', '0')

    await userEvent.click(screen.getByRole('radio', { name: /Independent/ }))
    expect(latest[0].rating).toBe(3)
    expect(screen.queryByText('Not rated yet')).not.toBeInTheDocument()
  })

  it('tells apart the controls of a concept listed twice by its section', async () => {
    render(<Harness />)
    await userEvent.type(screen.getByLabelText('Concepts'), 'loops{Enter}')
    await userEvent.type(screen.getByLabelText('Concepts'), 'loops{Enter}')
    expect(screen.getByRole('button', { name: 'Remove loops (1 of 2)' })).toBeInTheDocument()
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'In note text: loops (1 of 2)' }), 'warmup')
    expect(screen.getByRole('button', { name: 'Remove loops (in Warm-up)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove loops (2 of 2)' })).toBeInTheDocument()
  })

  it('keeps a new concept out of the note text until it is put in a section', async () => {
    let latest: ConceptEntry[] = []
    render(<Harness onChange={(c) => (latest = c)} />)
    await userEvent.type(screen.getByLabelText('Concepts'), 'loops{Enter}')
    const where = screen.getByRole('combobox', { name: 'In note text: loops' })
    expect(where).toHaveValue('')
    expect(latest[0]).not.toHaveProperty('inNote')
    await userEvent.selectOptions(where, 'main')
    expect(latest[0].inNote).toBe('main')
    await userEvent.selectOptions(where, '')
    expect(latest[0]).not.toHaveProperty('inNote')
  })

  it('ignores blank input', async () => {
    render(<Harness />)
    await userEvent.type(screen.getByPlaceholderText(/Add a concept/), '   {Enter}')
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('hides the detail box behind Add detail, and keeps it open once it has text', async () => {
    render(<Harness />)
    await userEvent.type(screen.getByPlaceholderText(/Add a concept/), 'lists{Enter}')
    expect(screen.queryByLabelText('Detail for lists')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Add detail for lists' }))
    const detail = screen.getByLabelText('Detail for lists')
    await waitFor(() => expect(detail).toHaveFocus())
    // Left empty, it folds back into the button.
    await userEvent.tab()
    expect(screen.queryByLabelText('Detail for lists')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Add detail for lists' }))
    await userEvent.type(screen.getByLabelText('Detail for lists'), 'index errors')
    await userEvent.tab()
    expect(screen.getByLabelText('Detail for lists')).toHaveValue('index errors')
    expect(screen.queryByRole('button', { name: 'Add detail for lists' })).not.toBeInTheDocument()
  })

  it('offers last week’s concepts as chips that add them unrated', async () => {
    let latest: ConceptEntry[] = []
    render(<Harness lastWeek={['loops', 'lists']} onChange={(c) => (latest = c)} />)
    const chips = screen.getByRole('group', { name: /Repeat last week’s concepts/ })
    await userEvent.click(within(chips).getByRole('button', { name: 'Add loops' }))
    expect(latest).toEqual([expect.objectContaining({ name: 'loops', comment: '' })])
    expect(latest[0].rating).toBeUndefined()
    // A chip goes once its concept is in the list, and the row goes with the last one.
    expect(within(chips).queryByRole('button', { name: 'Add loops' })).not.toBeInTheDocument()
    await userEvent.type(screen.getByPlaceholderText(/Add a concept/), 'Lists{Enter}')
    expect(screen.queryByRole('group', { name: /Repeat last week/ })).not.toBeInTheDocument()
  })

  it('keeps a saved detail box open while you clear it to retype', async () => {
    function Seeded() {
      const [c, setC] = useState<ConceptEntry[]>([{ id: 'x', name: 'lists', rating: 2, comment: 'index errors' }])
      return (
        <StoreProvider>
          <ConceptEditor concepts={c} onChange={setC} />
        </StoreProvider>
      )
    }
    render(<Seeded />)
    const detail = screen.getByLabelText('Detail for lists')
    await userEvent.clear(detail)
    expect(detail).toBeInTheDocument()
    expect(detail).toHaveFocus()
    await userEvent.type(detail, 'off by one')
    expect(screen.getByLabelText('Detail for lists')).toHaveValue('off by one')
  })

  it('shows one chip for a concept that last week had in two cases', () => {
    render(<Harness lastWeek={['Loops', 'loops']} />)
    expect(within(screen.getByRole('group', { name: /Repeat last week/ })).getAllByRole('button')).toHaveLength(1)
  })

  it('keeps a half-typed name when a last-week chip is tapped', async () => {
    render(<Harness lastWeek={['loops']} />)
    const input = screen.getByPlaceholderText(/Add a concept/)
    await userEvent.type(input, 'recur')
    await userEvent.click(screen.getByRole('button', { name: 'Add loops' }))
    expect(screen.getByText('loops')).toBeInTheDocument()
    expect(input).toHaveValue('recur')
  })

  it('uses a wrapping, auto-sizing box for the detail, and keeps it on one logical line', async () => {
    let latest: ConceptEntry[] = []
    render(<Harness onChange={(c) => (latest = c)} />)
    await userEvent.type(screen.getByPlaceholderText(/Add a concept/), 'lists{Enter}')
    await userEvent.click(screen.getByRole('button', { name: 'Add detail for lists' }))
    const detail = screen.getByLabelText('Detail for lists')
    expect(detail.tagName).toBe('TEXTAREA')
    await userEvent.type(detail, 'first part{Enter}second part')
    expect(latest[0].comment).toBe('first partsecond part')
  })

  it('changes rating, stores a comment, and removes', async () => {
    let latest: ConceptEntry[] = []
    render(<Harness onChange={(c) => (latest = c)} />)
    await userEvent.type(screen.getByPlaceholderText(/Add a concept/), 'lists{Enter}')
    await userEvent.click(screen.getByRole('radio', { name: /Struggled/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Add detail for lists' }))
    await userEvent.type(screen.getByLabelText('Detail for lists'), 'index errors')
    expect(latest[0]).toMatchObject({ name: 'lists', rating: 1, comment: 'index errors' })
    await userEvent.click(screen.getByRole('button', { name: 'Remove lists' }))
    expect(latest).toHaveLength(0)
  })

  it('removes straight away and offers Undo, which puts the concept back in place', async () => {
    let latest: ConceptEntry[] = []
    render(<Harness onChange={(c) => (latest = c)} />)
    const input = screen.getByPlaceholderText(/Add a concept/)
    for (const n of ['loops', 'lists', 'events']) await userEvent.type(input, `${n}{Enter}`)
    await userEvent.click(within(screen.getByRole('radiogroup', { name: 'How lists went' })).getByRole('radio', { name: /Struggled/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Add detail for lists' }))
    await userEvent.type(screen.getByLabelText('Detail for lists'), 'off by one')

    await userEvent.click(screen.getByRole('button', { name: 'Remove lists' }))
    expect(latest.map((c) => c.name)).toEqual(['loops', 'events'])
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('lists removed.')

    await userEvent.click(within(status).getByRole('button', { name: 'Undo' }))
    expect(latest.map((c) => c.name)).toEqual(['loops', 'lists', 'events'])
    expect(latest[1]).toMatchObject({ rating: 1, comment: 'off by one' })
    expect(status).toBeEmptyDOMElement()
  })
})
