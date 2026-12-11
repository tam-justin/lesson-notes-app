import type { Activity, AppData, Lesson } from '../types'
import { defaultProjectId } from './projects'

const blank = (a: Activity) => !a.name.trim() && a.concepts.length === 0 && !a.details.trim()

/** Nothing was written in the lesson: no activities, concepts, plan, private notes, note text or (older) jots. */
export const isEmptyLesson = (l: Lesson) =>
  // Jots are no longer shown, but a lesson holding only jots still holds the instructor's words.
  l.jots.length === 0 &&
  blank(l.warmup) &&
  blank(l.main) &&
  !l.nextPlan.trim() &&
  !l.privateNotes.trim() &&
  Object.keys(l.noteEdits).length === 0 &&
  !l.noteWritten

/**
 * Empty and still as created: the date is the day it was started and the project is the one a new lesson would get.
 * Only such a lesson is thrown away automatically on leave, so one set up on purpose (say, to backfill last Tuesday)
 * is kept even before anything is written in it.
 */
export const isUntouchedLesson = (l: Lesson, data: AppData) =>
  isEmptyLesson(l) &&
  l.date === new Date(l.startedAt).toLocaleDateString('en-CA') &&
  l.projectId === defaultProjectId({ ...data, lessons: data.lessons.filter((x) => x.id !== l.id) }, l.studentId)

const weekday =(date: string) => new Date(`${date}T00:00`).getDay()

export type TodayLead =
  | { kind: 'continue'; lesson: Lesson }
  | { kind: 'start'; studentId: string }
  | null

/**
 * What Today leads with: a lesson in progress today, or else the student most likely to be next, meaning one who has
 * not had a lesson today, preferring the usual weekday (most lessons on today's weekday), then the most recent lesson.
 */
export function todayLead(data: Pick<AppData, 'students' | 'lessons'>, date: string): TodayLead {
  const live = data.lessons
    .filter((l) => l.date === date && !l.noteWritten)
    .sort((a, b) => b.startedAt - a.startedAt)[0]
  if (live) return { kind: 'continue', lesson: live }

  const day = weekday(date)
  const ranked = data.students
    .filter((s) => !data.lessons.some((l) => l.studentId === s.id && l.date === date))
    .map((s) => {
      const theirs = data.lessons.filter((l) => l.studentId === s.id && l.date < date)
      return {
        id: s.id,
        usual: theirs.filter((l) => weekday(l.date) === day).length,
        last: theirs.reduce((m, l) => (l.date > m ? l.date : m), ''),
      }
    })
    .sort((a, b) => b.usual - a.usual || b.last.localeCompare(a.last))
  return ranked[0] ? { kind: 'start', studentId: ranked[0].id } : null
}
