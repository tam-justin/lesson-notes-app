import { useEffect, useRef, useState } from 'react'

const read = () => window.location.hash.replace(/^#/, '') || '/'

/** "/lessons/abc/note" and "/lessons/abc" are the same page with a different tab. */
const page = (p: string) => p.split('/').slice(0, 3).join('/')

/**
 * The current hash path. `onLeave` runs in the same event as the route change, before the next page renders, so a
 * state change it makes (such as discarding an empty lesson) never shows on the new page first.
 */
export function useRoute(onLeave?: (prev: string, next: string) => void) {
  const [path, setPath] = useState(read)
  const current = useRef(path)
  const leave = useRef(onLeave)
  useEffect(() => {
    leave.current = onLeave
  })
  const moved = useRef(false)
  useEffect(() => {
    const on = () => {
      const prev = current.current
      const next = read()
      current.current = next
      leave.current?.(prev, next)
      // Switching tabs within a page keeps focus and scroll; a new page starts at the top and announces its heading.
      moved.current = page(prev) !== page(next)
      setPath(next)
      if (moved.current) window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  // Runs after the new page has rendered (a parent's effects run after its children's).
  useEffect(() => {
    if (!moved.current) return
    moved.current = false
    const target = document.querySelector<HTMLElement>('main h1') ?? document.getElementById('main')
    target?.focus({ preventScroll: true })
  }, [path])
  return path
}

export const navigate = (p: string) => {
  window.location.hash = p
}
