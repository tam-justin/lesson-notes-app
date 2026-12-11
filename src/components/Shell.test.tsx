import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { StoreProvider, useStore } from '../store'
import { flushSave } from '../test/helpers'
import { Shell } from './Shell'

function AddStudent() {
  const { addStudent } = useStore()
  return <button onClick={() => addStudent({ firstName: 'Riley' })}>add</button>
}

const setup = () =>
  render(
    <StoreProvider>
      <Shell path="/">
        <AddStudent />
      </Shell>
    </StoreProvider>,
  )

afterEach(() => vi.restoreAllMocks())

describe('Shell', () => {
  it('marks the current section in the navigation', () => {
    setup()
    expect(screen.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Students' })).not.toHaveAttribute('aria-current')
  })

  it('marks Students on a lesson page, where the back link leads to the student', () => {
    render(
      <StoreProvider>
        <Shell path="/lessons/l1/note">x</Shell>
      </StoreProvider>,
    )
    expect(screen.getByRole('link', { name: 'Students' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Today' })).not.toHaveAttribute('aria-current')
  })

  it('keeps highlight yellow off the current nav item', () => {
    setup()
    expect(screen.getByRole('link', { name: 'Today' }).className).not.toMatch(/hilite/)
  })

  it('skip link moves focus to the content without changing the route', async () => {
    window.location.hash = '#/students'
    setup()
    const link = screen.getByRole('link', { name: 'Skip to content' })
    await act(async () => link.click())
    expect(window.location.hash).toBe('#/students')
    expect(document.activeElement).toBe(screen.getByRole('main'))
  })

  it('shows no warning while saving works', async () => {
    setup()
    await act(async () => screen.getByRole('button', { name: 'add' }).click())
    await flushSave()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('warns when changes cannot be saved to the device', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    setup()
    await act(async () => screen.getByRole('button', { name: 'add' }).click())
    await flushSave()
    expect(screen.getByRole('alert')).toHaveTextContent(/Couldn’t save to this device/)
    // In the flow, so it never covers the page's first controls.
    expect(screen.getByRole('alert').className).toContain('sticky')
    expect(screen.getByRole('alert').className).not.toContain('fixed')
  })
})
