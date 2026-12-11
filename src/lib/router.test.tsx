import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useRoute } from './router'

function App() {
  const path = useRoute()
  const [, section, , sub] = path.split('/')
  return (
    <main id="main" tabIndex={-1}>
      <h1 tabIndex={-1}>{section || 'home'}</h1>
      <a href="#/lessons/l1/note">{sub ?? 'tab'}</a>
    </main>
  )
}

const go = (hash: string) =>
  act(() => {
    window.location.hash = hash
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  })

describe('useRoute', () => {
  it('moves focus to the new page heading after a route change', async () => {
    render(<App />)
    await go('#/students')
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'students' }))
  })

  it('leaves focus alone when only the tab within a page changes', async () => {
    window.location.hash = '#/lessons/l1'
    render(<App />)
    const link = screen.getByRole('link')
    link.focus()
    await go('#/lessons/l1/note')
    expect(document.activeElement).toBe(link)
  })

  it('scrolls to the top for a new page, but not for a tab within the same page', async () => {
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    window.location.hash = '#/students/s1'
    render(<App />)
    await go('#/students/s1/concepts')
    expect(scroll).not.toHaveBeenCalled()
    await go('#/settings')
    expect(scroll).toHaveBeenCalledWith(0, 0)
    scroll.mockRestore()
  })

  it('runs onLeave with the old and new path before the new page renders', async () => {
    const seen: string[] = []
    function Probe() {
      const path = useRoute((prev, next) => seen.push(`leave ${prev} -> ${next}`))
      seen.push(`render ${path}`)
      return null
    }
    window.location.hash = '#/lessons/l1'
    render(<Probe />)
    seen.length = 0
    await go('#/')
    expect(seen[0]).toBe('leave /lessons/l1 -> /')
    expect(seen).toContain('render /')
  })
})
