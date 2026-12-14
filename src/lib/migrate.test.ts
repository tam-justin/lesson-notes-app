import { describe, expect, it } from 'vitest'
import { migrate } from './migrate'
import { resolveNote, upgradeBaseline } from './note'

const v1Lesson = (over: object = {}) => ({
  id: 'l1', studentId: 's1', date: '2026-10-01', startedAt: 0,
  warmup: { name: '', concepts: [], details: '' },
  main: { name: 'Enemies', concepts: [{ id: 'c', name: 'loops', rating: 3, comment: '' }], details: '' },
  nextPlan: '', privateNotes: '', jots: [], note: null, noteWritten: false, ...over,
})

describe('migrate', () => {
  it('moves a v1 student project and language into a project and links their lessons', () => {
    const out = migrate({
      students: [{ id: 's1', firstName: 'Maya', project: 'Space Shooter', language: 'Scratch', createdAt: 5 }],
      lessons: [v1Lesson()],
    })
    expect(out.version).toBe(2)
    expect(out.students[0]).not.toHaveProperty('project')
    expect(out.projects).toHaveLength(1)
    expect(out.projects[0]).toMatchObject({ studentId: 's1', name: 'Space Shooter', language: 'Scratch', status: 'active' })
    expect(out.lessons[0].projectId).toBe(out.projects[0].id)
    expect(out.lessons[0]).not.toHaveProperty('note')
  })

  it('creates no project for a v1 student without one', () => {
    const out = migrate({ students: [{ id: 's1', firstName: 'Leo', createdAt: 0 }], lessons: [v1Lesson()] })
    expect(out.projects).toEqual([])
    expect(out.lessons[0].projectId).toBeNull()
  })

  it('keeps hand-edited v1 note sections as overrides and drops untouched snapshots', () => {
    const out = migrate({
      students: [{ id: 's1', firstName: 'Maya', createdAt: 0 }],
      lessons: [
        v1Lesson({
          note: [
            { heading: 'Warmup', body: '' },
            { heading: 'Main activity', body: 'My own wording.' },
            { heading: 'Plan for next week', body: '' },
          ],
        }),
      ],
    })
    expect(Object.keys(out.lessons[0].noteEdits)).toEqual(['Main activity'])
    expect(out.lessons[0].noteEdits['Main activity'].text).toBe('My own wording.')
  })

  it('passes v2 data through and tolerates garbage', () => {
    const v2 = { version: 2, students: [{ id: 'a', firstName: 'A', createdAt: 0 }], projects: [], lessons: [], theme: 'dark', lastBackup: null }
    expect(migrate(v2).students).toHaveLength(1)
    expect(migrate(v2).theme).toBe('dark')
    expect(migrate(null).students).toEqual([])
    expect(migrate('nope').lessons).toEqual([])
  })

  it('brings note baselines saved under the old template wording up to date, so edits are not all marked stale', () => {
    const old = 'Our main activity was "Maze". Riley worked independently on loops. Regarding loops, indexing was tricky.'
    const data = migrate({
      version: 2,
      students: [{ id: 's1', firstName: 'Riley', createdAt: 0 }],
      projects: [],
      lessons: [{
        ...v1Lesson(), note: undefined,
        main: { name: 'Maze', concepts: [{ id: 'c', name: 'loops', rating: 3, comment: 'indexing was tricky' }], details: '' },
        noteEdits: { 'Main activity': { text: 'My own words about Maze.', baseline: old } },
      }],
    })
    const main = resolveNote({ firstName: 'Riley' }, data.lessons[0])[1]
    expect(main.stale).toBe(false)
    expect(main.body).toBe('My own words about Maze.')
  })

  it('keeps the stored baseline as saved', () => {
    const old = 'Our main activity was "Maze". Regarding loops, ok.'
    const data = migrate({
      version: 2, students: [{ id: 's1', firstName: 'Riley', createdAt: 0 }], projects: [],
      lessons: [{ ...v1Lesson(), note: undefined, noteEdits: { 'Main activity': { text: 'x', baseline: old } } }],
    })
    expect(data.lessons[0].noteEdits['Main activity'].baseline).toBe(old)
  })

  it('does not mark a section stale when the instructor writes "Regarding" in today\'s wording', () => {
    const lesson = {
      ...v1Lesson(), note: undefined, nextPlan: 'Regarding the boss level, add a health bar.',
    }
    const data = migrate({ version: 2, students: [{ id: 's1', firstName: 'Riley', createdAt: 0 }], projects: [], lessons: [lesson] })
    const plan = resolveNote({ firstName: 'Riley' }, data.lessons[0])[2]
    const edited = { ...data.lessons[0], noteEdits: { [plan.heading]: { text: 'Mine.', baseline: plan.generated } } }
    const reloaded = migrate({ ...data, lessons: [edited] })
    expect(resolveNote({ firstName: 'Riley' }, reloaded.lessons[0])[2].stale).toBe(false)
  })

  describe('per-activity concepts', () => {
    // Text the template produced when concepts were kept per activity, for a concept in both activities.
    const warmText = 'We started with Quiz. Riley worked independently on loops. With loops, it was quick.'
    const mainText = 'Our main activity was Maze. Riley found loops challenging and needed a lot of guidance. With loops, off by one.'
    const old = {
      ...v1Lesson(), note: undefined,
      warmup: { name: 'Quiz', concepts: [{ id: 'a', name: 'loops', rating: 3, comment: 'it was quick' }], details: '' },
      main: { name: 'Maze', concepts: [{ id: 'b', name: 'loops', rating: 1, comment: 'off by one' }], details: '' },
    }

    it('produce the same note text after moving to the lesson, so edited sections do not go stale', () => {
      const data = migrate({
        version: 2, students: [{ id: 's1', firstName: 'Riley', createdAt: 0 }], projects: [],
        lessons: [{ ...old, noteEdits: { Warmup: { text: 'Mine.', baseline: warmText }, 'Main activity': { text: 'Mine too.', baseline: mainText } } }],
      })
      const [warm, main] = resolveNote({ firstName: 'Riley' }, data.lessons[0])
      expect(warm.generated).toBe(warmText)
      expect(main.generated).toBe(mainText)
      expect([warm.stale, main.stale]).toEqual([false, false])
    })

    it('leave an unedited v1 note unedited', () => {
      const data = migrate({
        students: [{ id: 's1', firstName: 'Riley', createdAt: 0 }],
        lessons: [{ ...old, note: [{ heading: 'Warmup', body: warmText }, { heading: 'Main activity', body: mainText }, { heading: 'Plan for next week', body: '' }] }],
      })
      expect(data.lessons[0].noteEdits).toEqual({})
      expect(data.lessons[0].concepts.map((c) => [c.rating, c.inNote])).toEqual([[3, 'warmup'], [1, 'main']])
    })
  })

  it('rewrites only the old wording of a baseline', () => {
    expect(upgradeBaseline('We started with "Go!". Fine.')).toBe('We started with Go! Fine.')
    expect(upgradeBaseline('We started with Maze. Regarding loops, ok.')).toBe('We started with Maze. With loops, ok.')
    // The instructor's notes after the blank line are theirs, so "Regarding" there stays.
    expect(upgradeBaseline('We started with "Maze".\n\nRegarding the boss level, add a health bar.'))
      .toBe('We started with Maze.\n\nRegarding the boss level, add a health bar.')
    const current = 'Our main activity was Maze. With loops, Riley was "stuck" at first.'
    expect(upgradeBaseline(current)).toBe(current)
  })
})
