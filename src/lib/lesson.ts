import type { Activity, Lesson } from '../types'

const blank = (a: Activity) => !a.name.trim() && !a.details.trim()

/** Nothing was written in the lesson: no activities, concepts, plan, homework, private notes, note text or (older) jots. */
export const isEmptyLesson = (l: Lesson) =>
  // Jots are no longer shown, but a lesson holding only jots still holds the instructor's words.
  l.jots.length === 0 &&
  blank(l.warmup) &&
  blank(l.main) &&
  l.concepts.length === 0 &&
  !l.nextPlan.trim() &&
  !l.homework.trim() &&
  !l.privateNotes.trim() &&
  Object.keys(l.noteEdits).length === 0 &&
  !l.noteWritten

/**
 * Empty and still as created: the date is the day it was started and the project is the one it was created with.
 * Only such a lesson is thrown away automatically on leave, so one set up on purpose (say, to backfill last Tuesday)
 * is kept even before anything is written in it. Lessons from before the creation project was recorded never are.
 */
export const isUntouchedLesson = (l: Lesson) =>
  isEmptyLesson(l) &&
  l.createdProjectId !== undefined &&
  l.projectId === l.createdProjectId &&
  l.date === new Date(l.startedAt).toLocaleDateString('en-CA')
