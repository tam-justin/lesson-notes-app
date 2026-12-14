import { Shell } from './components/Shell'
import { useRoute } from './lib/router'
import { LessonPage } from './pages/Lesson'
import { SettingsPage } from './pages/Settings'
import { StudentPage } from './pages/Student'
import { StudentsPage } from './pages/Students'
import { TodayPage } from './pages/Today'
import { useStore } from './store'

export default function App() {
  const { discardIfEmpty } = useStore()
  // Leaving a lesson with nothing in it (opened by mistake, or started and abandoned) throws it away, before the next
  // page renders. Switching between its Lesson and Note tabs is not leaving.
  const path = useRoute((prev, next) => {
    const [, section, id] = prev.split('/')
    // Same lesson means the same id segment, not a prefix: /lessons/ab is not /lessons/abc.
    const [, nextSection, nextId] = next.split('/')
    if (section === 'lessons' && id && !(nextSection === 'lessons' && nextId === id)) discardIfEmpty(id)
  })
  const [, section, id, sub] = path.split('/')
  let page = <TodayPage />
  if (section === 'students') page = id ? <StudentPage id={id} tab={sub === 'concepts' || sub === 'projects' || sub === 'logins' ? sub : 'timeline'} /> : <StudentsPage />
  else if (section === 'lessons' && id) page = <LessonPage key={id} id={id} view={sub === 'note' ? 'note' : 'capture'} />
  else if (section === 'settings') page = <SettingsPage />
  return <Shell path={path}>{page}</Shell>
}
