export type Rating = 1 | 2 | 3 | 4

export const RATING_LABELS: Record<Rating, string> = {
  1: 'Struggled',
  2: 'Needed support',
  3: 'Independent',
  4: 'Breezed through',
}

export interface ConceptEntry {
  id: string
  name: string
  /** Missing until the instructor rates it; an unrated concept stays out of the note. */
  rating?: Rating
  comment: string
  /**
   * Concepts belong to the whole lesson and are listed separately on the note form, so by default they stay out of the
   * note text. Set, the concept's rating and detail are written into that activity's section.
   */
  inNote?: ActivityKey
}

export type ActivityKey = 'warmup' | 'main'

export interface Activity {
  name: string
  details: string
}

export interface Jot {
  id: string
  at: number
  text: string
}

export interface NoteSection {
  heading: string
  body: string
}

/** A hand-edited (or AI-polished) note section. `baseline` is the generated text it was derived from. */
export interface NoteEdit {
  text: string
  baseline: string
}

export interface Lesson {
  id: string
  studentId: string
  projectId: string | null
  /** The project the lesson was created with, so a lesson whose project was changed on purpose is never auto-discarded. */
  createdProjectId?: string | null
  date: string
  startedAt: number
  warmup: Activity
  main: Activity
  /** Concepts covered in the lesson as a whole. */
  concepts: ConceptEntry[]
  nextPlan: string
  /** Homework for the week, kept for reference; it has its own box on the note form, so it is never in the note. */
  homework: string
  privateNotes: string
  jots: Jot[]
  noteEdits: Record<string, NoteEdit>
  noteWritten: boolean
}

/** A student's login for a site or app, kept in case they forget it or the instructor needs their account. */
export interface StudentLogin {
  id: string
  site: string
  username: string
  password: string
}

export interface Student {
  id: string
  firstName: string
  createdAt: number
  logins: StudentLogin[]
}

export interface Project {
  id: string
  studentId: string
  name: string
  language: string
  status: 'active' | 'done'
  createdAt: number
}

export type Theme = 'system' | 'light' | 'dark'

export interface AppData {
  version: 2
  students: Student[]
  projects: Project[]
  lessons: Lesson[]
  theme: Theme
  lastBackup: number | null
}
