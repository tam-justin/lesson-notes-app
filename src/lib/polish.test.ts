import { describe, expect, it, vi } from 'vitest'
import { concept, lesson, student } from '../test/factories'
import { polishSection } from './llm'
import { requiredTerms, sectionFacts } from './note'
import {
  activityNames, checkPolish, DRAFT_EXAMPLES, EXAMPLES, findName, neutralizePronouns, paragraphStarts, parseReview, restoreParagraphs,
} from './polish'

// All names and lesson details in these tests are invented. Never paste real student data into fixtures.
const facts = [
  'Activity: Tic Tac Toe Game',
  'Concepts covered: loops, lists',
  'Riley worked independently on loops and needed some support with lists.',
  "Instructor's notes: built the board and random computer moves",
]

describe('checkPolish', () => {
  const good = 'For the main activity, we worked on Tic Tac Toe Game, which covered loops and lists. Riley worked independently on loops and needed some support with lists.\n\nRiley built the board and added random computer moves.'

  it('accepts a faithful rewrite', () => {
    expect(checkPolish(good, facts, ['loops', 'lists'])).toEqual([])
  })

  it('rejects output that drops a concept', () => {
    expect(checkPolish('We built a game board.', facts, ['loops', 'lists']).join()).toMatch(/left out: loops; lists/)
  })

  it('rejects invented filler words but allows words that were in the facts', () => {
    expect(checkPolish(`${good} This reinforced foundational skills.`, facts, []).join()).toMatch(/filler.*reinforced.*foundational/)
    expect(checkPolish('We practiced.\n\nWe did great loops.',["Instructor's notes: great loops"], [])).toEqual([])
  })

  it('rejects gendered pronouns', () => {
    expect(checkPolish(`${good} He did well.`, facts, [])[0]).toMatch(/gendered pronouns \(he\)/)
  })

  it('rejects empty and rambling output', () => {
    expect(checkPolish('  ', facts, [])).toEqual(['the output was empty'])
    expect(checkPolish('word '.repeat(200), facts, []).join()).toMatch(/longer than the facts justify/)
  })

  it('treats hyphenation and case in concept names as equal', () => {
    expect(checkPolish('We covered For-Loops.', ['x'], ['for loops'])).toEqual([])
  })

  describe('activity names', () => {
    const typo = ['Activity: Binary Seach Practice', 'Concepts covered: loops']

    it('finds the name unquoted in the text, allowing an obvious one or two letter typo fix', () => {
      expect(checkPolish('We worked on Binary Search Practice, covering loops.', typo, ['loops'])).toEqual([])
      expect(checkPolish('We worked on Binary Seach Practice, covering loops.', typo, ['loops'])).toEqual([])
      expect(checkPolish('We worked on binary search practice, covering loops.', typo, ['loops'])).toEqual([])
    })

    it('rejects a reworded name and tells the model the original', () => {
      const p = checkPolish('We tackled Binary Find Practice, covering loops.', typo, ['loops'])
      expect(p).toHaveLength(1)
      expect(p[0]).toContain('"Binary Seach Practice"')
      expect(p[0]).toContain('without quotes')
    })

    it('still accepts a quoted name, which polishing then unquotes', () => {
      expect(checkPolish('We worked on "Binary Search Practice", covering loops.', typo, ['loops'])).toEqual([])
    })

    it('gives a short name less slack, so it cannot match an unrelated word', () => {
      const maze = ['Activity: Maze']
      expect(checkPolish('We made a game.', maze, [])[0]).toMatch(/dropped the activity name "Maze"/)
      expect(checkPolish('We built the maze.', maze, [])).toEqual([])
    })

    it('still reads facts that quote the name, as older lessons did', () => {
      expect(activityNames(['Activity: "Pong"', 'Activity: Maze Runner'])).toEqual(['Pong', 'Maze Runner'])
    })

    it('matches names with punctuation exactly as written, and across hyphens and spacing', () => {
      const rps = ['Activity: Rock, Paper, Scissors, Lizard, Spock']
      expect(checkPolish('We played Rock, Paper, Scissors, Lizard, Spock.', rps, [])).toEqual([])
      expect(checkPolish('We played Rock Paper Scissors Lizard Spock.', rps, [])).toEqual([])
      expect(findName('We built Tic-Tac-Toe today.', 'Tic Tac Toe')).toBe('Tic-Tac-Toe')
      expect(findName('We built Tic Tac Toe today.', 'Tic-Tac-Toe')).toBe('Tic Tac Toe')
      expect(findName('We built TicTacToe today.', 'Tic Tac Toe')).toBe('TicTacToe')
    })

    it('counts a swap of neighbouring letters as one typo, even in a short name', () => {
      expect(checkPolish('We built Pong.', ['Activity: Pnog'], [])).toEqual([])
      expect(checkPolish('We built Snake.', ['Activity: Snaek'], [])).toEqual([])
      // Still only one edit for a short name, and never into a different common word.
      expect(checkPolish('We built Ping Pang.', ['Activity: Pnog'], []).join()).toMatch(/at most one letter/)
      expect(checkPolish('We made a game.', ['Activity: Maze'], []).join()).toMatch(/activity name "Maze"/)
    })

    it('says the real limit in the problem it reports', () => {
      expect(checkPolish('We played chess.', ['Activity: Binary Seach Practice'], []).join()).toMatch(/at most two letters/)
      expect(checkPolish('We played chess.', ['Activity: Snake'], []).join()).toMatch(/at most one letter/)
    })

    it('finds a name split or merged by one word', () => {
      expect(findName('We played TicTac Toe today.', 'Tic Tac Toe')).toBe('TicTac Toe')
      expect(findName('We played tic tac toe.', 'Tic Tac Toe')).toBe('tic tac toe')
      expect(findName('We played chess.', 'Tic Tac Toe')).toBeNull()
    })

    it('matches a name with no letters or digits exactly', () => {
      expect(findName('Our main activity was 🎮 today.', '🎮')).toBe('🎮')
      expect(findName('Our main activity was a game.', '🎮')).toBeNull()
    })

    it('rejects a dropped name', () => {
      expect(checkPolish('We worked on loops.', typo, ['loops'])[0]).toMatch(/changed or dropped the activity name/)
    })

    it('rejects stray quoted text but allows quotes that came from the facts', () => {
      expect(checkPolish('We worked on Pong, and it was "amazing".', ['Activity: Pong'], [])[0]).toMatch(/"amazing"/)
      expect(checkPolish('We worked on Pong. They said "I get it now".', ['Activity: Pong', 'About loops: said "I get it now"'], [])).toEqual([])
    })

    it('requires nothing when no activity was named', () => {
      expect(checkPolish('Next week, we will add scoring.', ['Plan for next week: add scoring'], [])).toEqual([])
    })
  })

  it('the few-shot examples obey their own rules, and write names without quotes', () => {
    for (const x of EXAMPLES) {
      expect(checkPolish(x.text, x.facts, [])).toEqual([])
      expect(x.text).not.toMatch(/["“]/)
    }
    for (const x of DRAFT_EXAMPLES) {
      const draft = { text: x.facts[0], knownTerms: [], student: x.student, activity: x.activity }
      expect(checkPolish(x.text, x.facts, [], draft)).toEqual([])
      expect(x.text).not.toMatch(/["“]|\b(he|she|her|his)\b/i)
    }
  })
})

function fakeEngine(replies: string[]) {
  const create = vi.fn()
  for (const r of replies) create.mockResolvedValueOnce({ choices: [{ message: { content: r } }] })
  return { engine: { chat: { completions: { create } } } as never, create }
}

const input = { student: 'Riley', heading: 'Main activity', facts, required: ['loops', 'lists'] }
const good = 'We worked on Tic Tac Toe Game, covering loops and lists. Riley worked independently on loops and needed some support with lists.\n\nRiley built the board and added random computer moves.'

describe('polishSection', () => {
  it('returns the first reply when it passes the check', async () => {
    const { engine, create } = fakeEngine([good])
    const r = await polishSection(engine, input)
    expect(r).toEqual({ text: good, ok: true, problems: [] })
    expect(create).toHaveBeenCalledOnce()
    const sent = create.mock.calls[0][0]
    expect(sent.temperature).toBeLessThanOrEqual(0.3)
    expect(sent.messages.at(-1).content).toContain('- Activity: Tic Tac Toe Game')
  })

  it('takes the quotes off an activity name the model quoted anyway', async () => {
    const { engine } = fakeEngine([good.replace('Tic Tac Toe Game', '“Tic Tac Toe Game”')])
    const r = await polishSection(engine, input)
    expect(r).toEqual({ text: good, ok: true, problems: [] })
  })

  it('strips an empty thinking block some models prepend', async () => {
    const { engine } = fakeEngine([`<think>\n\n</think>\n\n${good}`])
    expect((await polishSection(engine, input)).text).toBe(good)
  })

  it('retries once, telling the model what was wrong', async () => {
    const { engine, create } = fakeEngine(['He built a board.', good])
    const r = await polishSection(engine, input)
    expect(r.ok).toBe(true)
    expect(create).toHaveBeenCalledTimes(2)
    const retry = create.mock.calls[1][0].messages.at(-1).content as string
    expect(retry).toMatch(/rejected/)
    expect(retry).toMatch(/gendered pronouns/)
    expect(retry).toMatch(/left out/)
  })

  it('reports failure when the retry is still bad so the caller keeps its draft', async () => {
    const { engine, create } = fakeEngine(['He built a board.', 'She built a board.'])
    const r = await polishSection(engine, input)
    expect(r.ok).toBe(false)
    expect(r.problems.length).toBeGreaterThan(0)
    expect(create).toHaveBeenCalledTimes(2)
  })
})

describe('sectionFacts', () => {
  const l = lesson({
    main: { name: 'Tic Tac Toe', details: 'built the board' },
    concepts: [concept('loops', 3, '', 'main'), concept('lists', 2, 'indexing was tricky', 'main'), concept('events', 4)],
    nextPlan: 'add a scoreboard',
  })

  it('lists the activity, concepts, ratings, comments and raw notes as separate facts', () => {
    expect(sectionFacts(student({ firstName: 'Riley' }), l, 'Main activity')).toEqual([
      'Activity: Tic Tac Toe',
      'Concepts covered: loops and lists',
      'Riley worked independently on loops and needed some support with lists.',
      'About lists: indexing was tricky',
      "Instructor's notes: built the board",
    ])
  })

  it('gives the plan as one fact and nothing for an empty section', () => {
    expect(sectionFacts(student(), l, 'Plan for next week')).toEqual(['Plan for next week: add a scoreboard'])
    expect(sectionFacts(student(), l, 'Warmup')).toEqual([])
  })

  it('requires the concept names of the matching activity only', () => {
    expect(requiredTerms(l, 'Main activity')).toEqual(['loops', 'lists'])
    expect(requiredTerms(l, 'Warmup')).toEqual([])
    expect(requiredTerms(l, 'Plan for next week')).toEqual([])
  })
})

describe('checkPolish on a hand-edited draft', () => {
  const draftText = 'We worked on Maze Runner. Riley needed some support with lists.'
  const draft = { text: draftText, knownTerms: ['loops', 'conditionals', 'lists'], activity: 'Maze Runner' }

  it('accepts a light clean-up of the draft', () => {
    const out = 'We worked on Maze Runner. Riley needed some support with lists.'
    expect(checkPolish(out, [draftText], [], draft)).toEqual([])
  })

  it('rejects text that puts back a concept the instructor removed', () => {
    const out = 'We worked on Maze Runner. Riley worked independently on loops and needed some support with lists.'
    const problems = checkPolish(out, [draftText], [], draft)
    expect(problems.join(' ')).toContain('put back details the instructor removed: loops')
  })

  it('rejects added content that is not in the draft', () => {
    const out = 'We worked on Maze Runner. Riley needed some support with lists, then explored recursion and sorting algorithms.'
    expect(checkPolish(out, [draftText], [], draft).join(' ')).toContain('not in the draft')
  })

  it('checks the unquoted activity name of a hand-edited section', () => {
    const out = 'We worked on Labyrinth Runner. Riley needed some support with lists.'
    expect(checkPolish(out, [draftText], [], draft).join(' ')).toMatch(/dropped the activity name "Maze Runner"/)
  })

  it('allows a typo fix in the name, checked against the draft’s spelling', () => {
    const typo = { text: 'We worked on maze runnr. Riley did well.', knownTerms: [], activity: 'maze runnr' }
    expect(checkPolish('We worked on Maze Runner. Riley did well.', [typo.text], [], typo)).toEqual([])
    // The lesson's own spelling can differ slightly from the draft's; the draft is what gets matched.
    const renamed = { ...typo, activity: 'Maze Runner' }
    expect(checkPolish('We worked on Maze Runner. Riley did well.', [typo.text], [], renamed)).toEqual([])
  })

  it('checks punctuated and hyphenated names in a hand-edited section', () => {
    const rps = { text: 'We played Rock, Paper, Scissors, Lizard, Spock. Riley did well.', knownTerms: [], activity: 'Rock, Paper, Scissors, Lizard, Spock' }
    expect(checkPolish(rps.text, [rps.text], [], rps)).toEqual([])
    const ttt = { text: 'We built Tic-Tac-Toe. Riley did well.', knownTerms: [], activity: 'Tic Tac Toe' }
    expect(checkPolish('We built Tic-Tac-Toe. Riley did well.', [ttt.text], [], ttt)).toEqual([])
    expect(checkPolish('We built Noughts and Crosses. Riley did well.', [ttt.text], [], ttt).join()).toMatch(/activity name "Tic-Tac-Toe"/)
  })

  it('does not require a name the instructor took out of their text', () => {
    const noName = { text: 'Riley needed some support with lists.', knownTerms: ['lists'], activity: 'Maze Runner' }
    expect(checkPolish('Riley needed some support with lists.', [noName.text], [], noName)).toEqual([])
  })

  it('does not accept a concept or a different word as the activity name', () => {
    const facts = ['Activity: Loop', 'Concepts: loops']
    expect(checkPolish('Riley worked independently on loops.', facts, ['loops']).join()).toMatch(/activity name "Loop"/)
    expect(checkPolish('We built Shake. Riley did well.', ['Activity: Snake'], []).join()).toMatch(/activity name "Snake"/)
    // A real typo fix (a swap) still passes.
    expect(checkPolish('We built Snake. Riley did well.', ['Activity: Snaek'], [])).toEqual([])
  })

  it('reports an instructor quote separately from the activity name', () => {
    const draft = { text: 'We built Maze Runner. Riley said "this is my favorite".', knownTerms: [], activity: 'Maze Runner' }
    const problems = checkPolish('We built Maze Runner. Riley liked it.', [draft.text], [], draft).join()
    expect(problems).toMatch(/quoted text "this is my favorite"/)
    expect(problems).not.toMatch(/activity name/)
  })

  it('reports a dropped quote as a quote in a section with no activity, such as the plan', () => {
    const draft = { text: 'Riley asked "can we make it harder". Next week we will add levels.', knownTerms: [], activity: '' }
    const problems = checkPolish('Next week we will add levels.', [draft.text], [], draft).join()
    expect(problems).toMatch(/quoted text "can we make it harder"/)
    expect(problems).not.toMatch(/activity name/)
  })

  it('lets a longer name lose a doubled letter even when that leaves a common word', () => {
    expect(checkPolish('We built Game. Riley did well.', ['Activity: Gamee'], [])).toEqual([])
  })

  it('keeps checking a name an older draft quoted', () => {
    const old = { text: 'We worked on "Maze Runner". Riley did well.', knownTerms: [] }
    expect(checkPolish('We worked on Maze Runner. Riley did well.', [old.text], [], old)).toEqual([])
    expect(checkPolish('We worked on Mazes. Riley did well.', [old.text], [], old).join()).toMatch(/activity name "Maze Runner"/)
  })
})

describe('polishSection on a hand-edited section', () => {
  const draftText = 'We worked on Maze Runner. Riley needed some support with lists.'
  const editInput = {
    student: 'Riley', heading: 'Main activity', facts: [draftText], draft: draftText, activity: 'Maze Runner',
    knownTerms: ['lists'], required: [],
  }

  it('names the activity for the model and unquotes it in the result', async () => {
    const { engine, create } = fakeEngine(['We worked on "Maze Runner". Riley needed some support with lists.'])
    const r = await polishSection(engine, editInput)
    expect(r).toEqual({ text: draftText, ok: true, problems: [] })
    expect(create.mock.calls[0][0].messages.at(-1).content).toContain('Activity: Maze Runner\nDRAFT:')
  })

  it('rejects a reworded activity name and keeps the draft', async () => {
    const bad = 'We worked on Labyrinth Runner. Riley needed some support with lists.'
    const { engine } = fakeEngine([bad, bad])
    const r = await polishSection(engine, editInput)
    expect(r.ok).toBe(false)
    expect(r.problems.join()).toMatch(/activity name "Maze Runner"/)
  })
})

describe('checkPolish keeps the instructor\'s details', () => {
  const noKnown = (text: string) => ({ text, knownTerms: [] as string[] })

  it('accepts corrected spellings in an edited draft', () => {
    const text = 'we tryed it then there was evry bug fixed'
    const out = 'We tried it, and then every bug was fixed.'
    expect(checkPolish(out, [text], [], noKnown(text))).toEqual([])
  })

  it('rejects a dropped sentence', () => {
    const text = 'We used random numbers for the enemy positions. Jo did a lot of careful testing.'
    const problems = checkPolish('We used random numbers for the enemy positions.', [text], [], noKnown(text))
    expect(problems.join()).toMatch(/dropped or rewrote a detail: "Jo did a lot of careful testing."/)
  })

  it('rejects a dropped number, but not one that was kept', () => {
    const text = 'We ran the timer for 2 mins and 30 rounds.'
    expect(checkPolish('We ran the timer for 2 mins and 30 rounds.', [text], [], noKnown(text))).toEqual([])
    expect(checkPolish('We ran the timer for a few mins and many rounds.', [text], [], noKnown(text)).join()).toMatch(/dropped numbers.*2; 30/)
  })

  it('rejects "we" turned into a name or "they"', () => {
    const text = 'We used random numbers for the enemy positions.'
    expect(checkPolish('Jo used random numbers for the enemy positions.', [text], [], noKnown(text)).join()).toMatch(/changed "we"/)
    expect(checkPolish('They used random numbers for the enemy positions.', [text], [], noKnown(text)).join()).toMatch(/changed "we"/)
  })

  it('tolerates a synonym or two inside a sentence', () => {
    const text = 'We found the longest part of the string and counted how many times it repeats.'
    const out = 'We found the longest stretch of the string and counted how often it repeats.'
    expect(checkPolish(out, [text], [], noKnown(text))).toEqual([])
  })

  it('rejects merged paragraphs', () => {
    const text = 'We built the board.\n\nNext we added moves.'
    expect(checkPolish('We built the board. Next we added moves.', [text], [], noKnown(text)).join()).toMatch(/merged paragraphs/)
    expect(checkPolish('We built the board.\n\nNext we added moves.', [text], [], noKnown(text))).toEqual([])
  })

  it('applies the same coverage to the instructor notes in a facts-based polish', () => {
    const f = ['Activity: Maze', "Instructor's notes: we used the Replit editor and saved 3 copies"]
    expect(checkPolish('We started with Maze.\n\nWe used the Replit editor and saved 3 copies.', f, [])).toEqual([])
    expect(checkPolish('We started with Maze. We used an editor.', f, []).join()).toMatch(/dropped/)
  })
})

describe('neutralizePronouns', () => {
  it('swaps subject and possessive pronouns for the name', () => {
    expect(neutralizePronouns('We did some polishing for his app.', 'Riley')).toBe('We did some polishing for their app.')
    expect(neutralizePronouns('She finished and he helped her app along.', 'Riley')).toBe('Riley finished and Riley helped their app along.')
    expect(neutralizePronouns('It was hers.', 'Riley')).toBe('It was their.')
  })

  it('keeps "her" as the name when it is the object', () => {
    expect(neutralizePronouns('We gave her a hint and helped her.', 'Riley')).toBe('We gave Riley a hint and helped Riley.')
  })

  it('leaves text without gendered pronouns alone', () => {
    expect(neutralizePronouns('We did their app, then theirs.', 'Riley')).toBe('We did their app, then theirs.')
  })

  it('does not count the student name as new content in an edited draft', () => {
    const text = 'Wrapped up his app and fixed a couple of bugs.'
    const out = 'Riley wrapped up their app and fixed a couple of bugs.'
    expect(checkPolish(out, [text], [], { text, knownTerms: [], student: 'Riley' })).toEqual([])
  })
})

describe('restoreParagraphs', () => {
  const starts = paragraphStarts([], 'Built a countdown timer for 2 mins.\n\nNext Riley tried adding a high score.')

  it('finds where the later paragraphs of the source begin', () => {
    expect(starts).toEqual(['Next Riley tried adding a high score.'])
    expect(paragraphStarts(['Activity: "Maze"', "Instructor's notes: built the board"])).toEqual(['built the board'])
    expect(paragraphStarts(['Activity: "Maze"'])).toEqual([])
  })

  it('puts a break back before the sentence that matches the source paragraph', () => {
    const merged = 'We built a countdown timer for 2 mins. Next Riley tried adding a high score. It worked.'
    expect(restoreParagraphs(merged, starts)).toBe(
      'We built a countdown timer for 2 mins.\n\nNext Riley tried adding a high score. It worked.',
    )
  })

  it('treats a single newline in the source as a paragraph break too', () => {
    const single = paragraphStarts([], 'Built a timer for 2 mins.\nNext Riley tried adding a high score.')
    expect(single).toEqual(['Next Riley tried adding a high score.'])
    const folded = 'We built a timer for 2 mins. Next Riley tried adding a high score.'
    expect(restoreParagraphs(folded, single)).toBe('We built a timer for 2 mins.\n\nNext Riley tried adding a high score.')
  })

  it('leaves text that already has its paragraphs alone', () => {
    const ok = 'We built a timer.\n\nNext Riley tried adding a high score.'
    expect(restoreParagraphs(ok, starts)).toBe(ok)
  })
})

describe('invented sentences from the lesson facts', () => {
  const f = ['Activity: Todo App', 'Concepts covered: functions and lists', 'Riley worked independently on functions and needed some support with lists.']

  it('rejects a sentence about guidance that no fact mentions', () => {
    const out = 'Our main activity was Todo App. Riley worked independently on functions and needed some support with lists. With lists, Riley received some guidance.'
    expect(checkPolish(out, f, [], undefined, 'Riley').join()).toMatch(/added a sentence that is not in the facts: "With lists, Riley received some guidance."/)
  })

  it('accepts a faithful restatement', () => {
    const out = 'Our main activity was Todo App. Riley worked independently on functions and needed some support with lists.'
    expect(checkPolish(out, f, [], undefined, 'Riley')).toEqual([])
  })
})

describe('parseReview', () => {
  it('reads numbered and star lists, and a prose finding that is not a list', () => {
    expect(parseReview('1. dropped the timer detail\n2) tense changed')).toEqual(['dropped the timer detail', 'tense changed'])
    expect(parseReview('* rating blurred')).toEqual(['rating blurred'])
    expect(parseReview('The AFTER drops the random numbers sentence.')).toEqual(['The AFTER drops the random numbers sentence.'])
  })

  it('treats prose that says there are no differences as clean', () => {
    expect(parseReview('There are no differences in meaning.')).toEqual([])
    expect(parseReview('Everything matches the source.')).toEqual([])
    expect(parseReview('Both versions have the same meaning.')).toEqual([])
  })

  it('treats OK and an empty reply as no findings', () => {
    expect(parseReview('OK')).toEqual([])
    expect(parseReview('  ok.\n')).toEqual([])
    expect(parseReview('')).toEqual([])
  })

  it('reads one finding per dash line and ignores chatter', () => {
    const reply = 'Here are the differences:\n- "needed support" became "worked independently" for lists\n- dropped "random moves"\nHope this helps'
    expect(parseReview(reply)).toEqual(['"needed support" became "worked independently" for lists', 'dropped "random moves"'])
  })
})

describe('polishSection with a review pass', () => {
  const withReview = { ...input, review: true }

  it('accepts the polish when the reviewer finds nothing, using one extra call', async () => {
    const { engine, create } = fakeEngine([good, 'OK'])
    const r = await polishSection(engine, withReview)
    expect(r).toEqual({ text: good, ok: true, problems: [] })
    expect(create).toHaveBeenCalledTimes(2)
    const review = create.mock.calls[1][0].messages.at(-1).content as string
    expect(review).toContain('BEFORE:')
    expect(review).toContain('Activity: Tic Tac Toe Game')
    expect(review).toContain(`AFTER:\n${good}`)
  })

  it('rewrites once when the reviewer finds a change, and accepts a clean rewrite', async () => {
    const fixed = `${good} Riley built the board and added random computer moves.`
    const { engine, create } = fakeEngine([good, '- dropped "random computer moves"', fixed])
    const r = await polishSection(engine, withReview)
    expect(r).toEqual({ text: fixed, ok: true, problems: [] })
    expect(create).toHaveBeenCalledTimes(3)
    expect(create.mock.calls[2][0].messages.at(-1).content).toContain('dropped "random computer moves"')
  })

  it('keeps the polish that passed when the review rewrite breaks the checks', async () => {
    const { engine } = fakeEngine([good, '- dropped a detail', 'He built a board.'])
    const r = await polishSection(engine, withReview)
    expect(r).toEqual({ text: good, ok: true, problems: [] })
  })

  it('requires the instructor notes in their own paragraph on the facts path', () => {
    const merged = good.replace('\n\n', ' ')
    expect(checkPolish(merged, facts, ['loops', 'lists']).join()).toMatch(/new paragraph/)
  })

  it('skips the review when the polish already failed its checks', async () => {
    const { engine, create } = fakeEngine(['He built a board.', 'She built a board.'])
    expect((await polishSection(engine, withReview)).ok).toBe(false)
    expect(create).toHaveBeenCalledTimes(2)
  })
})
