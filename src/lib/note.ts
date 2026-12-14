import type { ActivityKey, ConceptEntry, Lesson, NoteSection, Rating, Student } from '../types'

const list = (items: string[]) =>
  items.length <= 1
    ? (items[0] ?? '')
    : items.length === 2
      ? `${items[0]} and ${items[1]}`
      : `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`

const sentence = (s: string) => {
  const t = s.trim()
  if (!t) return ''
  const cap = t[0].toUpperCase() + t.slice(1)
  return /[.!?]$/.test(cap) ? cap : `${cap}.`
}

const PHRASE: Record<Rating, (c: string) => string> = {
  4: (c) => `handled ${c} with ease`,
  3: (c) => `worked independently on ${c}`,
  2: (c) => `needed some support with ${c}`,
  1: (c) => `found ${c} challenging and needed a lot of guidance`,
}

/** Rating groups, best first, as clauses like "worked independently on loops". */
function ratingClauses(concepts: ConceptEntry[]) {
  return ([4, 3, 2, 1] as Rating[])
    .map((r) => {
      const names = concepts.filter((c) => c.rating === r).map((c) => c.name)
      return names.length ? PHRASE[r](list(names)) : ''
    })
    .filter(Boolean)
}

/** One sentence for the facts the AI sees. */
function ratingSentence(first: string, concepts: ConceptEntry[]) {
  const parts = ratingClauses(concepts)
  return parts.length ? `${first} ${list(parts)}.` : ''
}

/** For the note itself: at most two clauses per sentence, so three or four ratings do not become one run-on. */
function ratingSentences(first: string, concepts: ConceptEntry[]) {
  const parts = ratingClauses(concepts)
  const out: string[] = []
  for (let i = 0; i < parts.length; i += 2) out.push(`${first} ${list(parts.slice(i, i + 2))}.`)
  return out
}

const VERB_FIRST = /^(\w+ed|got|had|made|ran|wrote|took|found|did|forgot|kept|knew|saw|said|asked)\b/i

/**
 * A comment is the instructor's fragment. One that starts with a verb ("forgot to reset the index") gets the student
 * as its subject; anything else ("indexing was tricky") stands on its own after "With <concept>,".
 */
function commentSentence(first: string, concept: string, text: string) {
  const end = /[.!?]$/.test(text) ? '' : '.'
  if (VERB_FIRST.test(text)) return `With ${concept}, ${first} ${text[0].toLowerCase()}${text.slice(1)}${end}`
  const keep = text.split(/\s/)[0] === first || /^[A-Z]{2,}|^I\b/.test(text)
  return `With ${concept}, ${keep ? text : text[0].toLowerCase() + text.slice(1)}${end}`
}

/** A concept joins the note once it is rated; until then the instructor has not said how it went. */
const rated = (concepts: ConceptEntry[]) => concepts.filter((c) => c.rating)

/**
 * The concepts written into an activity's section: only those the instructor chose to put there, once rated. The rest
 * are listed on the note form already, so repeating them in the text would say everything twice.
 */
const inSection = (lesson: Lesson, key: ActivityKey) => rated(lesson.concepts.filter((c) => c.inNote === key))

const KEY_OF: Record<string, ActivityKey> = { Warmup: 'warmup', 'Main activity': 'main' }

/** What an activity says, in one place: both the template note and the AI's facts are built from this. */
function activityParts(first: string, lesson: Lesson, key: ActivityKey) {
  const a = lesson[key]
  const concepts = inSection(lesson, key)
  return {
    name: a.name.trim(),
    concepts: concepts.map((c) => c.name),
    rating: ratingSentence(first, concepts),
    comments: concepts.filter((c) => c.comment.trim()).map((c) => ({ concept: c.name, text: c.comment.trim() })),
    details: a.details.trim(),
  }
}

function activityText(first: string, lesson: Lesson, key: ActivityKey, lead: string) {
  const p = activityParts(first, lesson, key)
  // Every concept in the note carries a rating, so the rating sentences already name them all.
  const summary = [
    // No quotes around the activity name: in a note to a parent they read as scare quotes.
    p.name && sentence(`${lead} ${p.name}`),
    ...ratingSentences(first, inSection(lesson, key)),
    ...p.comments.map((c) => commentSentence(first, c.concept, c.text)),
  ]
    .filter(Boolean)
    .join(' ')
  return [summary, p.details && sentence(p.details)].filter(Boolean).join('\n\n')
}

/** The raw facts behind a section, one per line, for the AI to turn into prose. */
export function sectionFacts(student: Pick<Student, 'firstName'>, lesson: Lesson, heading: string): string[] {
  if (heading === 'Plan for next week') {
    return lesson.nextPlan.trim() ? [`Plan for next week: ${lesson.nextPlan.trim()}`] : []
  }
  const p = activityParts(student.firstName, lesson, KEY_OF[heading] ?? 'main')
  return [
    p.name && `Activity: ${p.name}`,
    p.concepts.length && `Concepts covered: ${list(p.concepts)}`,
    p.rating,
    ...p.comments.map((c) => `About ${c.concept}: ${c.text}`),
    p.details && `Instructor's notes: ${p.details}`,
  ].filter((f): f is string => typeof f === 'string' && f !== '')
}

/** The activity a section is about, as typed on the lesson. */
export const activityName = (lesson: Lesson, heading: string) =>
  heading === 'Warmup' ? lesson.warmup.name.trim() : heading === 'Main activity' ? lesson.main.name.trim() : ''

/** Concept names that must appear in a polished version of the section. */
export function requiredTerms(lesson: Lesson, heading: string): string[] {
  const key = KEY_OF[heading]
  return key ? inSection(lesson, key).map((c) => c.name) : []
}

/** Concepts chosen for the note text but not rated yet, so not in it. */
export const unratedCount = (lesson: Lesson) => lesson.concepts.filter((c) => c.inNote && !c.rating).length

export function templateNote(student: Pick<Student, 'firstName'>, lesson: Lesson): NoteSection[] {
  const first = student.firstName
  return [
    { heading: 'Warmup', body: activityText(first, lesson, 'warmup', 'We started with') },
    { heading: 'Main activity', body: activityText(first, lesson, 'main', 'Our main activity was') },
    { heading: 'Plan for next week', body: lesson.nextPlan.trim() ? sentence(lesson.nextPlan) : '' },
  ]
}

export interface ResolvedSection extends NoteSection {
  /** What the template generates from the lesson right now. */
  generated: string
  /** The section has a hand-edited or polished override. */
  edited: boolean
  /** The lesson changed after the override was made, so the override may be out of date. */
  stale: boolean
}

/**
 * The template once quoted the activity name ('We started with "Maze".') and introduced comments with "Regarding".
 * Used only to compare: a baseline saved in that wording still counts as current when upgrading it gives exactly
 * today's generated text. Stored baselines are never rewritten, because the same words can be the instructor's own.
 */
export const upgradeBaseline = (b: string) => {
  // Only the template's own first paragraph changed; the instructor's notes after the blank line are left as written.
  const cut = b.indexOf('\n\n')
  const head = cut === -1 ? b : b.slice(0, cut)
  const tail = cut === -1 ? '' : b.slice(cut)
  return (
    head
      .replace(/^(We started with|Our main activity was) "(.*?)"\.(?=\s|$)/, (_, lead: string, name: string) =>
        `${lead} ${name}${/[.!?]$/.test(name) ? '' : '.'}`)
      .replace(/(^|[.!?]\s+)Regarding (?=[^,]+,)/g, '$1With ') + tail
  )
}

const isStale = (baseline: string, generated: string) =>
  baseline !== generated && upgradeBaseline(baseline) !== generated

/** The live note: generated text, except where the user has overridden a section. */
export function resolveNote(student: Pick<Student, 'firstName'>, lesson: Lesson): ResolvedSection[] {
  return templateNote(student, lesson).map(({ heading, body: generated }) => {
    const edit = lesson.noteEdits[heading]
    return {
      heading,
      body: edit ? edit.text : generated,
      generated,
      edited: !!edit,
      stale: !!edit && isStale(edit.baseline, generated),
    }
  })
}

/**
 * What a section is called on screen and in the copied note. `heading` itself is the section's stored key (saved edits
 * are keyed by it), so it never changes; only the label does.
 */
const LABELS: Record<string, string> = { Warmup: 'Warm-up', 'Main activity': 'Main Activity', 'Plan for next week': 'Plan' }
export const sectionLabel = (heading: string) => LABELS[heading] ?? heading

export const blankSections =(note: NoteSection[]) => note.filter((s) => !s.body.trim()).map((s) => sectionLabel(s.heading))

export const toPlain = (note: NoteSection[]) =>
  note.filter((s) => s.body.trim()).map((s) => `${sectionLabel(s.heading)}\n${s.body.trim()}`).join('\n\n')

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export const toHtml = (note: NoteSection[]) =>
  note
    .filter((s) => s.body.trim())
    .map((s) => `<h2>${esc(sectionLabel(s.heading))}</h2>${s.body.trim().split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}`)
    .join('')
