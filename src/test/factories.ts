import type { ActivityKey, ConceptEntry, Lesson, Project, Rating, Student } from '../types'

export const student = (over: Partial<Student> = {}): Student => ({
  id: 's1', firstName: 'Maya', createdAt: 0, logins: [], ...over,
})

export const project = (over: Partial<Project> = {}): Project => ({
  id: 'p1', studentId: 's1', name: 'Space Shooter', language: 'Scratch', status: 'active', createdAt: 0, ...over,
})

export const concept = (name: string, rating: Rating, comment = '', inNote?: ActivityKey): ConceptEntry => ({
  id: name, name, rating, comment, ...(inNote ? { inNote } : {}),
})

export const lesson = (over: Partial<Lesson> = {}): Lesson => ({
  id: 'l1',
  studentId: 's1',
  projectId: null,
  date: '2026-10-02',
  startedAt: 0,
  warmup: { name: '', details: '' },
  main: { name: '', details: '' },
  concepts: [],
  nextPlan: '',
  homework: '',
  privateNotes: '',
  jots: [],
  noteEdits: {},
  noteWritten: false,
  ...over,
})
