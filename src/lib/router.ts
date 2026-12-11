import { useEffect, useRef, useState } from 'react'

const read = () => window.location.hash.replace(/^#/, '') || '/'

/** "/lessons/abc/note" and "/lessons/abc" are the same page with a different tab. */
const page = (p: string) => p.split('/').slice(0, 3).join('/')

export function useRoute() {
  const [path, setPath] = useState(read)
  const moved = useRef(false)
  useEffect(() => {
    const on = () => {
      const next = read()
      setPath((prev) => {
        // Switching tabs within a page keeps focus on the tab; a new page announces itself through its heading.
        moved.current = page(prev) !== page(next)
        return next
      })
      window.scrollTo(0, 0)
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
