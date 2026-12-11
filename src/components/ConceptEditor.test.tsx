import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { StoreProvider } from '../store'
import type { ConceptEntry } from '../types'
import { ConceptEditor } from './ConceptEditor'

function Harness({ onChange }: { onChange?: (c: ConceptEntry[]) => void }) {
  const [c, setC] = useState<ConceptEntry[]>([])
  return (
    <StoreProvider>
      <ConceptEditor section="Warmup" concepts={c} onChange={(n) => (setC(n), onChange?.(n))} />
    </StoreProvider>
  )
}

describe('ConceptEditor', () => {
  it('adds a concept on Enter, unrated until a rating is picked', async () => {
    let latest: ConceptEntry[] = []
    render(<Harness onChange={(c) => (latest = c)} />)
    await userEvent.type(screen.getByLabelText('Warmup Concepts'), 'for loops{Enter}')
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

  it('labels the concept box with its section', () => {
    render(<Harness />)
    expect(screen.getByLabelText(/Warmup concepts/i)).toHaveAttribute('placeholder', expect.stringMatching(/Add a concept/))
  })

  it('ignores blank input', async () => {
    render(<Harness />)
    await userEvent.type(screen.getByPlaceholderText(/Add a concept/), '   {Enter}')
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('uses a wrapping, auto-sizing box for the detail, and keeps it on one logical line', async () => {
    let latest: ConceptEntry[] = []
    render(<Harness onChange={(c) => (latest = c)} />)
    await userEvent.type(screen.getByPlaceholderText(/Add a concept/), 'lists{Enter}')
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
