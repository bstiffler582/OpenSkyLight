/**
 * Turns one spoken or typed sentence ("add Tommy's baseball practice Saturday at
 * 9:30am") into a draft event. Plain rules, no AI: the same sentence always gives
 * the same draft. Each recognized phrase is cut out of the sentence (leaving a
 * MARK), and what remains is the title.
 *
 * Anything that was guessed is listed in `check`, so the editor can point it out;
 * nothing is saved until the user has seen the draft.
 */
import { DateTime } from 'luxon'
import type { RecurrenceInput } from './types'

export type QuickEventCheck = 'title' | 'date' | 'time'

export interface QuickEventDraft {
  /** the sentence as entered */
  text: string
  title: string
  personIds: string[]
  /** YYYY-MM-DD */
  date: string
  /** last day, for all-day events */
  endDate: string
  allDay: boolean
  /** minutes from midnight */
  startMin: number
  endMin: number
  location: string
  recurrence: RecurrenceInput | null
  /** fields that were missing or guessed */
  check: QuickEventCheck[]
}

interface Person {
  id: string
  name: string
}

const MARK = '¦'
const DEFAULT_START = 9 * 60
const DEFAULT_MINUTES = 60
/** "June 3rd" said this many days later (or fewer) means the one just gone, not next year's. */
const RECENT_DAYS = 30
/** The editor's latest end time; events here don't run past midnight. */
const LAST_END = 24 * 60 - 5

// --- vocabulary ---------------------------------------------------------------

const HOUR_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const TEEN_WORDS = ['thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen']
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50 }
const ORDINAL_WORDS = [
  'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh',
  'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth',
  'twentieth', 'twenty first', 'twenty second', 'twenty third', 'twenty fourth', 'twenty fifth', 'twenty sixth',
  'twenty seventh', 'twenty eighth', 'twenty ninth', 'thirtieth', 'thirty first'
]
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

const HOUR_WORD = `(?:${HOUR_WORDS.join('|')})`
const MINUTE_WORD =
  `(?:(?:oh|o) ${HOUR_WORD}|(?:${Object.keys(TENS).join('|')})(?:[ -]${HOUR_WORD})?|` +
  `ten|eleven|twelve|${TEEN_WORDS.join('|')})`
const COUNT = `(?:\\d+|(?:a )?couple(?: of)?|an?|${HOUR_WORDS.join('|')})`
const MONTH =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?'
const WEEKDAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)day'
/** "sat" and "sun" are ordinary words too, so the short forms need a lead-in. */
const WEEKDAY_SHORT = '(?:mon|tues?|weds?|thu(?:rs?)?|fri|sat|sun)'
// reversed so "twenty first" is tried before "first"
const ORDINAL = `(?:\\d{1,2}(?:st|nd|rd|th)|${[...ORDINAL_WORDS].reverse().join('|')})`
const DAY_NUMBER = `(?:${ORDINAL}|\\d{1,2}(?![\\d:]))`
/** Little words in front of a phrase that go away with it ("on Friday", "and 9:30am"). */
const LEAD = '(?:(?:on|for|by|and|from|starting|beginning|at|around|about|@)\\s+)*'
const TO = '\\s*(?:to|until|till|through|thru|-|–)\\s*'

function countValue(word: string): number {
  if (/^\d+$/.test(word)) return Number(word)
  if (/couple/i.test(word)) return 2
  const i = HOUR_WORDS.indexOf(word.toLowerCase())
  return i >= 0 ? i + 1 : 1 // "a" / "an"
}

function dayNumber(word: string): number {
  const digits = /^\d+/.exec(word)
  return digits ? Number(digits[0]) : ORDINAL_WORDS.indexOf(word.toLowerCase()) + 1
}

/** 0 = Monday … 6 = Sunday */
const weekdayIndex = (word: string): number => WEEKDAYS.indexOf(word.slice(0, 3).toLowerCase())
const monthNumber = (word: string): number => MONTHS.indexOf(word.slice(0, 3).toLowerCase()) + 1

/** The working sentence; take() cuts a phrase out and returns the match. */
class Sentence {
  constructor(public text: string) {}
  find(pattern: string): RegExpExecArray | null {
    return new RegExp(pattern, 'i').exec(this.text)
  }
  take(pattern: string, replacement = ` ${MARK} `): RegExpExecArray | null {
    const m = this.find(pattern)
    if (m) this.text = this.text.slice(0, m.index) + replacement + this.text.slice(m.index + m[0].length)
    return m
  }
}

// --- clean-up -----------------------------------------------------------------

/** "nine thirty" → "9:30", "eight" → "8" */
function wordsToClock(words: string): string {
  const [hour, ...rest] = words.toLowerCase().split(/[\s-]+/)
  const h = HOUR_WORDS.indexOf(hour) + 1
  if (rest.length === 0) return String(h)
  let minutes = 0
  for (const w of rest) {
    if (w in TENS) minutes += TENS[w]
    else if (TEEN_WORDS.includes(w)) minutes += TEEN_WORDS.indexOf(w) + 13
    else minutes += HOUR_WORDS.indexOf(w) + 1 // "oh" adds 0
  }
  return `${h}:${String(minutes).padStart(2, '0')}`
}

/** "… to the grocery list. Yeah." → without the afterthought; "ad milk" → "add milk" */
export function dropSpeechNoise(text: string): string {
  return text
    .trim()
    .replace(/^(?:(?:um+|uh+)\b[\s,.]*)+/i, '')
    .replace(/(?:[\s,.]+(?:yeah|yep|um+|uh+))+[\s.!]*$/i, '')
    .replace(/^ad\s/i, 'add ')
}

/** Evens out the ways speech engines and people write the same thing. */
function normalize(raw: string): string {
  let s = dropSpeechNoise(raw)
    .replace(/[‘’]/g, "'")
    .replace(/[“”"¦]/g, '')
    .replace(/\b([ap])\.\s?m\b\.?/gi, '$1m')
    .replace(/[,;!?]+(?=\s|$)/g, ' ')
    .replace(/\.+(?=\s*$)/, '')
    .replace(/\s+/g, ' ')
    .trim()
  const replace = (pattern: string, fn: (...m: string[]) => string): void => {
    s = s.replace(new RegExp(pattern, 'gi'), fn)
  }
  // "9.30 am", "at 9.30", "from 6.30 to 8"
  replace('\\b(\\d{1,2})\\.([0-5]\\d)(?=\\s*[ap]m\\b)', (_m, h, m) => `${h}:${m}`)
  replace('\\b(at|from|between|to|until|till) (\\d{1,2})\\.([0-5]\\d)\\b(?!\\.)', (_m, a, h, m) => `${a} ${h}:${m}`)
  // "eleven: forty five am"
  replace(`\\b(${HOUR_WORD}): ?(?=${MINUTE_WORD}\\b)`, (_m, h) => `${h} `)
  // "half past eight", "quarter to nine"
  replace(`\\b(half|(?:a )?quarter) (past|after|to|til|till) (\\d{1,2}|${HOUR_WORD})\\b`, (_m, part, dir, hour) => {
    const h = countValue(hour)
    if (/past|after/i.test(dir)) return `${h}:${/half/i.test(part) ? '30' : '15'}`
    return `${h === 1 ? 12 : h - 1}:${/half/i.test(part) ? '30' : '45'}`
  })
  // "nine thirty am", "eight o'clock", "from two to four", "at nine thirty"
  const words = `${HOUR_WORD}(?:[ -]${MINUTE_WORD})?`
  replace(
    `\\b(${words})(?=\\s*(?:[ap]m\\b|o'?\\s?clock\\b|in the (?:morning|afternoon|evening)\\b))`,
    (_m, w) => wordsToClock(w)
  )
  replace(
    `\\b(from|between) (${words}) (to|until|till|and) (${words})\\b`,
    (_m, a, x, b, y) => `${a} ${wordsToClock(x)} ${b} ${wordsToClock(y)}`
  )
  replace(`\\b(at|until|till) (${words})\\b(?! (?:hours?|minutes?|days?|weeks?)\\b)`, (_m, a, w) => `${a} ${wordsToClock(w)}`)
  // "9 30 am", "at 9 30"
  replace('\\b(\\d{1,2}) ([0-5]\\d)(?=\\s*[ap]m\\b)', (_m, h, m) => `${h}:${m}`)
  replace('\\bat (\\d{1,2}) ([0-5]\\d)\\b', (_m, h, m) => `at ${h}:${m}`)
  return s
}

/** "please add a … to the calendar" → "…" */
function stripCommand(s: Sentence): void {
  s.take("^(?:(?:hey|ok|okay|please|can you|could you|would you|i need to|i want to|i'd like to|let's)\\s+)+", '')
  s.take('\\s+(?:to|on|in) (?:the|my|our) (?:family )?calendar\\b', '')
  const verb =
    s.take('^(?:add|create|schedule|enter|put(?: in| down)?|new(?! year))\\s+', '') ??
    s.take('^(?:make|set up)\\s+(?=(?:an?|the)\\s+(?:new\\s+)?(?:\\S+\\s+){0,3}(?:event|appointment)\\b)', '')
  s.take('^remind (?:me|us) (?:to|about|of)\\s+', '')
  const generic = s.take(
    '^(?:an?\\s+|the\\s+)?(?:new\\s+)?(?:calendar\\s+)?(?:event|entry)\\b(?:\\s+(?:for|called|named|titled|about))?\\s*:?\\s*',
    ''
  )
  // "a new event for Emma called Bedtime"
  if (generic) s.take('\\b(?:called|named|titled)\\b')
  // "create a new bedtime event": the event is new, not the bedtime (but "a new dentist
  // visit" could well mean a new dentist)
  if (verb)
    s.take("^(?:(?:an?|the|another)\\s+)?(?:brand )?(?:new|another)\\s+(?!years?\\b|year's)(?=(?:\\S+\\s+){1,4}?(?:event|entry|appointment)\\b)", '')
  // "add a dinner event with …": the word "event" belongs to the command, not the title
  if (verb) s.text = s.text.replace(/^((?:\S+\s+){1,4}?)event\b/i, '$1')
}

// --- times --------------------------------------------------------------------

type DayPart = 'morning' | 'afternoon' | 'evening'

interface Clock {
  hour: number
  minute: number
  half: 'am' | 'pm' | null
}

/** Five groups: hour, minute, am/pm, a/p, noon/midnight. */
const CLOCK =
  "(?:(\\d{1,2})(?::([0-5]\\d))?(?:\\s*(am|pm)\\b|([ap])\\b)?(?:\\s*o'?\\s?clock\\b)?|(noon|midday|midnight))"

/** Reads CLOCK's groups, which start at m[at]. */
function readClock(m: RegExpExecArray, at: number): Clock | null {
  const [hourText, minuteText, ampm, ap, named] = m.slice(at, at + 5)
  if (named) return { hour: 12, minute: 0, half: /midnight/i.test(named) ? 'am' : 'pm' }
  const hour = Number(hourText)
  const minute = Number(minuteText || 0)
  if (hour > 23) return null
  if (hour > 12 || hour === 0) return { hour: hour % 12, minute, half: hour >= 12 ? 'pm' : 'am' }
  const letter = (ampm || ap || '')[0]?.toLowerCase()
  return { hour, minute, half: letter === 'a' ? 'am' : letter === 'p' ? 'pm' : null }
}

const toMinutes = (c: Clock, half: 'am' | 'pm'): number => (c.hour % 12) * 60 + c.minute + (half === 'pm' ? 720 : 0)

/** "at 8" with no am/pm: what people most likely mean. */
function likelyHalf(hour: number, part: DayPart | null, context: string): 'am' | 'pm' {
  if (part) return part === 'morning' ? 'am' : 'pm'
  if (/\b(breakfast|brunch|sunrise)\b/i.test(context)) return hour === 12 || hour <= 4 ? 'pm' : 'am'
  if (/\b(dinner|supper|party|movies?|concert|drinks|night|bedtime)\b/i.test(context)) return 'pm'
  return hour <= 7 || hour === 12 ? 'pm' : 'am'
}

interface Times {
  startMin: number | null
  endMin: number | null
  /** am or pm had to be guessed */
  guessed: boolean
}

function takeTimeRange(s: Sentence, part: DayPart | null, context: string): Times | null {
  const pattern = `\\b${LEAD}(between\\s+)?${CLOCK}(${TO}|\\s+and\\s+)${CLOCK}(?![\\w/:])`
  const m = s.find(pattern)
  if (!m) return null
  const said = m[0]
  // "3 to 5" alone could be ages or a score: it needs a lead-in, am/pm or minutes
  const clear = /\b(?:from|between|at)\b/i.test(said) || /\d\s*[ap]m?\b|:\d\d|noon|midday|midnight/i.test(said)
  if (!clear || (/and/i.test(m[7]) && !m[1])) return null
  const start = readClock(m, 2)
  const end = readClock(m, 8)
  if (!start || !end) return null
  s.take(pattern)

  let startMin: number
  if (start.half) startMin = toMinutes(start, start.half)
  else if (end.half) {
    // "2 to 4pm" → 2pm, "11 to 1pm" → 11am
    const pm = toMinutes(start, 'pm')
    startMin = pm < toMinutes(end, end.half) ? pm : toMinutes(start, 'am')
  } else startMin = toMinutes(start, likelyHalf(start.hour, part, context))
  let endMin = toMinutes(end, end.half ?? 'am')
  if (!end.half && endMin <= startMin) endMin += 720
  if (endMin <= startMin) endMin = LAST_END // runs to midnight or beyond
  return { startMin, endMin, guessed: !start.half && !end.half && !part }
}

function takeTimes(s: Sentence, part: DayPart | null, context: string): Times {
  const range = takeTimeRange(s, part, context)
  if (range) return range

  // "at 12 Oak Street" is an address, not a time
  const notAddress =
    '(?!\\s+(?:[\\w.]+\\s+){1,2}(?:st|street|ave|avenue|rd|road|dr|drive|ln|lane|blvd|way|court|ct)\\b)'
  // each alternative keeps CLOCK's five groups
  const m =
    s.take(`\\b${LEAD}(?:(\\d{1,2})(?::([0-5]\\d))?(?:\\s*(am|pm)\\b|([ap])\\b)|(noon|midday|midnight)\\b)`) ??
    s.take(`\\b${LEAD}(\\d{1,2}):([0-5]\\d)(?![\\w/:])()()()`) ??
    s.take(`\\b${LEAD}(\\d{1,2})()\\s*o'?\\s?clock\\b()()()`) ??
    s.take(`(?:\\b(?:at|around)|@)\\s+(?:about\\s+|around\\s+)?(\\d{1,2})(?![\\w/:'])${notAddress}()()()()`)
  const clock = m && readClock(m, 1)
  if (!clock) return { startMin: null, endMin: null, guessed: false }
  return {
    startMin: toMinutes(clock, clock.half ?? likelyHalf(clock.hour, part, context)),
    endMin: null,
    guessed: !clock.half && !part
  }
}

/** "haircut tomorrow 10": a number on its own right after the day */
function takeBareHour(s: Sentence, context: string): number | null {
  const m = s.take(`(?<=${MARK}\\s*)([1-9]|1[0-2])(?=\\s*(?:${MARK}|$))`)
  if (!m) return null
  const hour = Number(m[1])
  return toMinutes({ hour, minute: 0, half: null }, likelyHalf(hour, null, context))
}

/** Where to start the time picker when no time was given. */
function usualStart(part: DayPart | null, context: string): number {
  if (part) return PART_START[part]
  if (/\bbreakfast\b/i.test(context)) return 8 * 60
  if (/\blunch\b/i.test(context)) return 12 * 60
  if (/\b(dinner|supper)\b/i.test(context)) return 18 * 60
  if (/\bnight\b/i.test(context)) return 19 * 60
  return DEFAULT_START
}

/** "for two hours", "for an hour and a half", "for 45 minutes" → minutes */
function takeDuration(s: Sentence): number | null {
  if (s.take('\\bfor (?:about )?(?:a )?half (?:an )?hour\\b')) return 30
  const tens = `(?:${Object.keys(TENS).join('|')}|ninety)(?:[ -]five)?`
  const m = s.take(
    `\\bfor (?:about )?(${tens}|${TEEN_WORDS.join('|')}|${COUNT})( and a half)? (hours?|hrs?|minutes?|mins?)( and a half)?\\b`
  )
  if (!m) return null
  const [first, second] = m[1].toLowerCase().split(/[ -]/)
  const teen = TEEN_WORDS.indexOf(first)
  const n =
    first === 'ninety' ? 90 : first in TENS ? TENS[first] : teen >= 0 ? teen + 13 : countValue(first)
  const total = n + (second ? 5 : 0) + (m[2] || m[4] ? 0.5 : 0)
  return Math.round(total * (/^h/i.test(m[3]) ? 60 : 1))
}

/** "tomorrow morning", "in the evening" (but not "game night" or "morning yoga") */
function takeDayPart(s: Sentence): DayPart | null {
  if (s.find('\\btonight\\b')) return 'evening'
  const m =
    s.take('\\bin the (morning|afternoon|evening)\\b') ??
    s.take('\\bat (night)\\b') ??
    s.take('\\bthis (morning|afternoon|evening)\\b', ' today ') ??
    // but "the last night of camp" is a title
    s.take('\\blast (night)\\b(?! of\\b)', ' yesterday ') ??
    s.take(`(?<=\\b(?:today|tomorrow|yesterday|${WEEKDAY}) )(morning|afternoon|evening|night)\\b`)
  if (!m) return null
  const word = m[1].toLowerCase()
  return word === 'night' ? 'evening' : (word as DayPart)
}

const PART_START: Record<DayPart, number> = { morning: 9 * 60, afternoon: 14 * 60, evening: 18 * 60 }

// --- dates --------------------------------------------------------------------

interface Dates {
  date: DateTime
  end?: DateTime
  guessed?: boolean
}

/** That date from `today` on, in this year or next; null when it doesn't exist. */
function upcoming(today: DateTime, month: number, day: number, year?: number): DateTime | null {
  for (const y of year ? [year] : [today.year, today.year + 1]) {
    const d = DateTime.fromObject({ year: y, month, day }, { zone: today.zone })
    if (d.isValid && (year || d >= today)) return d
  }
  return null
}

/** Like upcoming(), but a day that has only just passed is taken as that one, and marked as a guess. */
function nearest(today: DateTime, month: number, day: number, year?: number): Dates | null {
  const recent = upcoming(today.minus({ days: RECENT_DAYS }), month, day, year)
  if (!recent) return null
  return { date: recent, guessed: !year && recent < today }
}

/** The latest one before today. */
function lastWeekday(today: DateTime, index: number): DateTime {
  return nextWeekday(today, index, true).minus({ weeks: 1 })
}

function nextWeekday(today: DateTime, index: number, includeToday: boolean): DateTime {
  const ahead = (index + 1 - today.weekday + 7) % 7
  return today.plus({ days: ahead === 0 && !includeToday ? 7 : ahead })
}

const LEAD_IN = `\\b${LEAD}`
const WEEKDAY_IN_FRONT = `(?:(?:this |next |last )?${WEEKDAY}\\s+)?`

/** "July 3rd", "Saturday July 3 to 7", "the 3rd of July", "7/3" */
function takeCalendarDate(s: Sentence, today: DateTime): Dates | null {
  const monthDay =
    `${LEAD_IN}${WEEKDAY_IN_FRONT}(${MONTH})\\s+(?:the\\s+)?(${DAY_NUMBER})` +
    `(?:${TO}(?:(${MONTH})\\s+)?(${DAY_NUMBER})(?!\\s*[ap]m))?(?:\\s+(20\\d\\d))?(?!\\w)`
  let m = s.find(monthDay)
  if (m) {
    const found = nearest(today, monthNumber(m[1]), dayNumber(m[2]), m[5] ? Number(m[5]) : undefined)
    if (found) {
      s.take(monthDay)
      const { date } = found
      const end = m[4] ? upcoming(date, m[3] ? monthNumber(m[3]) : date.month, dayNumber(m[4])) : null
      return { ...found, end: end ?? undefined }
    }
  }
  const dayOfMonth = `${LEAD_IN}${WEEKDAY_IN_FRONT}(?:the\\s+)?(${DAY_NUMBER})\\s+of\\s+(${MONTH})(?!\\w)`
  m = s.find(dayOfMonth)
  if (m) {
    const found = nearest(today, monthNumber(m[2]), dayNumber(m[1]))
    if (found) {
      s.take(dayOfMonth)
      return found
    }
  }
  const slashed = `${LEAD_IN}${WEEKDAY_IN_FRONT}(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?(?![\\d/])`
  m = s.find(slashed)
  if (m) {
    const year = m[3] ? Number(m[3]) + (m[3].length === 2 ? 2000 : 0) : undefined
    const found = nearest(today, Number(m[1]), Number(m[2]), year)
    if (found) {
      s.take(slashed)
      return found
    }
  }
  // "the 15th", "Saturday the 20th"
  m = s.take(
    `${LEAD_IN}${WEEKDAY_IN_FRONT}the (${ORDINAL})(?=\\s*(?:${MARK}|$)|\\s+(?:at|from|with|for|in)\\b)`
  )
  if (m) {
    const day = dayNumber(m[1])
    for (let i = 0; i < 3; i++) {
      const date = today.startOf('month').plus({ months: i }).set({ day })
      if (date.day === day && date >= today) return { date }
    }
  }
  return null
}

function takeDate(s: Sentence, today: DateTime): Dates | null {
  if (s.take(`${LEAD_IN}(?:the )?day after tomorrow\\b`)) return { date: today.plus({ days: 2 }) }
  if (s.take(`${LEAD_IN}(?:today|tonight)(?:'s)?\\b`)) return { date: today }

  if (s.take(`${LEAD_IN}(?:the )?day before yesterday\\b`)) return { date: today.minus({ days: 2 }) }
  if (s.take(`${LEAD_IN}yesterday(?:'s)?\\b`)) return { date: today.minus({ days: 1 }) }

  // "a week ago Friday": the Friday before last
  let m = s.take(`${LEAD_IN}(${COUNT}) weeks? ago (?:on |this |last )?(${WEEKDAY})\\b`)
  if (m) return { date: lastWeekday(today, weekdayIndex(m[2])).minus({ weeks: countValue(m[1]) }), guessed: true }
  m = s.take(`${LEAD_IN}(${COUNT}) (day|week|month|year)s? ago\\b`)
  if (m) return { date: today.minus({ [`${m[2].toLowerCase()}s`]: countValue(m[1]) }) }

  m = s.take(`${LEAD_IN}(${COUNT}) weeks? from (${WEEKDAY}|today|tomorrow)\\b`)
  if (m) {
    const from = /^today/i.test(m[2])
      ? today
      : /^tomorrow/i.test(m[2])
        ? today.plus({ days: 1 })
        : nextWeekday(today, weekdayIndex(m[2]), false)
    return { date: from.plus({ weeks: countValue(m[1]) }) }
  }
  if (s.take(`${LEAD_IN}tomorrow(?:'s)?\\b`)) return { date: today.plus({ days: 1 }) }

  const calendarDate = takeCalendarDate(s, today)
  if (calendarDate) return calendarDate

  m = s.take(`\\bin (${COUNT}) (day|week|month)s?\\b`) ?? s.take(`\\b(${COUNT}) (day|week|month)s? from now\\b`)
  if (m) return { date: today.plus({ [`${m[2].toLowerCase()}s`]: countValue(m[1]) }) }

  // "Friday to Sunday"
  m = s.take(`${LEAD_IN}(this past |past |last |this |next )?(${WEEKDAY})${TO}(${WEEKDAY})\\b`)
  if (m) {
    const index = weekdayIndex(m[2])
    const date = /last|past/i.test(m[1] ?? '') ? lastWeekday(today, index) : nextWeekday(today, index, true)
    return { date, end: nextWeekday(date, weekdayIndex(m[3]), false) }
  }

  m =
    s.take(`${LEAD_IN}(next |last |this past |past |this coming |this |coming )?(${WEEKDAY})(?:'s)?( next week| last week)?\\b`) ??
    s.take(`\\b(?:on |for )?(next |last |this )(${WEEKDAY_SHORT})()\\b`) ??
    s.take(`\\bon ()(${WEEKDAY_SHORT})()\\b`) ??
    s.take(`()\\b(mon|tues?|weds?|thu(?:rs?)?|fri)()\\b(?=\\s*(?:${MARK}|$))`)
  if (m) {
    const index = weekdayIndex(m[2])
    const modifier = (m[1] ?? '').trim().toLowerCase()
    if (modifier.endsWith('past')) return { date: lastWeekday(today, index) }
    if (modifier === 'last' || /last/i.test(m[3])) {
      // same ambiguity as "next": on a Wednesday, "last Monday" could be two days ago
      const date = /last/i.test(m[3]) ? today.startOf('week').minus({ weeks: 1 }).plus({ days: index }) : lastWeekday(today, index)
      return { date, guessed: !/last/i.test(m[3]) && date >= today.startOf('week') }
    }
    if (modifier === 'next' || m[3]) {
      // the one in next calendar week; people differ on what "next Friday" means,
      // so it counts as a guess unless it's also the nearest one
      const date = today.startOf('week').plus({ weeks: 1, days: index })
      return { date, guessed: !m[3] && !date.equals(nextWeekday(today, index, false)) }
    }
    // on a Friday, "this Friday" is today, but plain "Friday" is usually a week away
    const isToday = today.weekday === index + 1
    return { date: nextWeekday(today, index, modifier === 'this'), guessed: isToday && modifier !== 'this' }
  }

  if (s.take(`${LEAD_IN}(?:this|the) weekend\\b`))
    return { date: today.weekday === 7 ? today : nextWeekday(today, 5, true), guessed: true }
  if (s.take(`${LEAD_IN}next weekend\\b`))
    return { date: today.startOf('week').plus({ weeks: 1, days: 5 }), guessed: true }
  if (s.take(`${LEAD_IN}(?:last|this past) weekend\\b`)) return { date: lastWeekday(today, 5), guessed: true }
  m = s.take(`${LEAD_IN}last (week|month|year)\\b(?! of\\b)`)
  if (m) return { date: today.minus({ [`${m[1].toLowerCase()}s`]: 1 }), guessed: true }
  m = s.take(`${LEAD_IN}next (week|month)\\b`)
  if (m) return { date: today.plus({ [`${m[1].toLowerCase()}s`]: 1 }), guessed: true }
  return null
}

function takeRecurrence(s: Sentence): RecurrenceInput | null {
  const day = `(?:${WEEKDAY}|${WEEKDAY_SHORT})s?`
  let m = s.take(`\\b(?:on )?every (other )?(${day}(?:(?: and | )(?:every )?${day})*)\\b`)
  if (m) {
    const days = m[2].match(new RegExp(`\\b${day}\\b`, 'gi')) ?? []
    return {
      freq: 'weekly',
      ...(m[1] ? { interval: 2 } : {}),
      byWeekdays: [...new Set(days.map(weekdayIndex))].sort((a, b) => a - b)
    }
  }
  if (s.take('\\b(?:on )?(?:every weekday|weekdays)\\b')) return { freq: 'weekly', byWeekdays: [0, 1, 2, 3, 4] }
  m = s.take('\\bevery (other )?(day|week|month|year)\\b')
  if (!m) return null
  const freqs: Record<string, RecurrenceInput['freq']> = { day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' }
  return { freq: freqs[m[2].toLowerCase()], ...(m[1] ? { interval: 2 } : {}) }
}

// --- people, place, title -----------------------------------------------------

const escapeRe = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Each way to say someone's name: the full name, or the first word if nobody else shares it. */
function nameMap(people: Person[]): Map<string, string> {
  const full = (p: Person): string => p.name.trim().toLowerCase().replace(/\s+/g, ' ')
  const first = (p: Person): string => full(p).split(' ')[0]
  const named = people.filter((p) => full(p))
  const names = new Map<string, string>()
  for (const p of named) if (named.filter((o) => first(o) === first(p)).length === 1) names.set(first(p), p.id)
  for (const p of named) names.set(full(p), p.id)
  return names
}

function takePeople(s: Sentence, people: Person[]): string[] {
  const found = new Set<string>()
  if (s.take('\\b(?:for|with) (?:everyone|everybody|all of us|the (?:whole |entire )?family)\\b'))
    for (const p of people) found.add(p.id)
  const names = nameMap(people)
  if (names.size > 0) {
    // speech and quick typing lose apostrophes, so "Tommys" counts as "Tommy's"
    const anyName = [...names.keys()].sort((a, b) => b.length - a.length).map(escapeRe).join('|')
    const NAME = `(?<![\\p{L}'])(?:${anyName})(?:'s|'|s)?(?![\\p{L}'])`
    const GROUP = `${NAME}(?:(?:\\s+and\\s+|\\s+)${NAME})*`
    for (const said of s.text.match(new RegExp(NAME, 'giu')) ?? []) {
      const key = said.toLowerCase()
      found.add(names.get(key) ?? names.get(key.replace(/(?:'s|'|s)$/, ''))!)
    }

    // The event already shows who it's for, so drop names the title doesn't need,
    // unless that would leave no title at all
    const drop = (pattern: string): void => {
      const rest = s.text.replace(new RegExp(pattern, 'iu'), ` ${MARK} `)
      if (finishTitle(rest)) s.text = rest
    }
    // "… for Tommy", "… with Mom and Dad" (kept when a guest is in there too)
    drop(`\\b(?:for|with)\\s+${GROUP}(?=\\s*(?:${MARK}|$))`)
    // "Tommy's practice", "Emma has piano" (but "Tommy's birthday" needs to say whose)
    drop(`^[\\s${MARK}]*${GROUP}(?:\\s+(?:has|have|had|needs|went to))?(?=\\s)(?!\\s+birthday)`)
  }
  return people.filter((p) => found.has(p.id)).map((p) => p.id)
}

/** The last "at …" that wasn't a time. */
function takeLocation(s: Sentence): string {
  const m = s.find(`^(.*)(?:\\bat|@)\\s+([^${MARK}]+?)(?=\\s+(?:with|for)\\s|\\s*${MARK}|\\s*$)`)
  if (!m || !/[\p{L}\d]/u.test(m[2])) return ''
  s.text = `${m[1]} ${MARK} ${s.text.slice(m[0].length)}`
  return m[2][0].toUpperCase() + m[2].slice(1)
}

/** Closes the gaps and trims little words left hanging at either end. */
function finishTitle(text: string): string {
  let t = text.replaceAll(MARK, ' ').replace(/\s+/g, ' ').trim()
  let before: string
  do {
    before = t
    t = t
      .replace(/^(?:an?|the|my|our|for|on|at|and|to|from|is|there's|we have|i have|we had|i had|we went to|i went to)(?:\s+|$)/i, '')
      .replace(/(?:^|\s+)(?:on|at|for|from|and|to|by|in|with|the|an?|is|-)$/i, '')
      .trim()
  } while (t !== before)
  return t && t[0].toUpperCase() + t.slice(1)
}

// --- putting it together ------------------------------------------------------

/** `now` supplies both "today" and the time zone. */
export function parseQuickEvent(text: string, opts: { people: Person[]; now: DateTime }): QuickEventDraft {
  const { people, now } = opts
  const today = now.startOf('day')
  const nowMin = now.hour * 60 + now.minute
  const check = new Set<QuickEventCheck>()
  const s = new Sentence(normalize(text))
  stripCommand(s)
  const context = s.text

  // order matters: each step sees what the earlier ones left behind
  let allDay = !!s.take('\\ball[ -]day(?: long)?\\b')
  const recurrence = takeRecurrence(s)
  const part = takeDayPart(s)
  const duration = takeDuration(s)
  const days = s.take(`\\bfor (${COUNT}) days\\b`)

  let times: Times
  let dates: Dates | null
  // "in two hours" and "an hour ago" set both the day and the time
  const ago = s.take(`\\b(half an|${COUNT}) (hour|minute)s? ago\\b`)
  const relative = ago ?? s.take(`\\bin (half an|${COUNT}) (hour|minute)s?\\b`)
  if (relative) {
    const n = /^half/i.test(relative[1]) ? 0.5 : countValue(relative[1])
    const at = now.plus({ minutes: (ago ? -1 : 1) * n * (/^h/i.test(relative[2]) ? 60 : 1) })
    const rounded = Math.round((at.hour * 60 + at.minute) / 5) * 5
    dates = { date: at.startOf('day') }
    times = { startMin: Math.min(rounded, LAST_END - 5), endMin: null, guessed: false }
  } else {
    times = takeTimes(s, part, context)
    dates = takeDate(s, today)
  }

  let startMin = times.startMin
  if (startMin === null && dates && !dates.end && !allDay && !days) {
    startMin = takeBareHour(s, context)
    if (startMin !== null) times.guessed = true
  }
  if (times.guessed) check.add('time')
  if (startMin === null) {
    if (dates?.end || days) allDay = true
    startMin = usualStart(part, context)
    if (!allDay) check.add('time')
  }
  // "today at 8" said in the afternoon means tonight
  if (times.guessed && dates?.date.equals(today) && startMin < 720 && startMin <= nowMin && times.endMin === null)
    startMin += 720
  let endMin = times.endMin ?? startMin + (duration ?? DEFAULT_MINUTES)
  if (endMin > LAST_END) {
    endMin = Math.max(LAST_END, startMin + 1)
    if (duration) check.add('time')
  }

  let date: DateTime
  if (dates) {
    date = dates.date
    if (dates.guessed) check.add('date')
  } else {
    // no day given: the next time that hour comes round
    date = !allDay && startMin <= nowMin ? today.plus({ days: 1 }) : today
    if (!recurrence?.byWeekdays) check.add('date')
  }
  // a weekly event starts on one of its own days
  if (recurrence?.byWeekdays) while (!recurrence.byWeekdays.includes(date.weekday - 1)) date = date.plus({ days: 1 })

  let endDate = date
  if (allDay && dates?.end) endDate = dates.end
  else if (allDay && days) endDate = date.plus({ days: Math.max(countValue(days[1]), 1) - 1 })
  else if (dates?.end) check.add('date') // days with a time: only the first day is used

  const location = takeLocation(s)
  // "At a party for Emma Friday": speech engines often hear "add" as "at". When
  // taking it as a place or time leaves no event behind, it must have been "add".
  const misheard = /^at\s+(?!\d|noon\b|mid(?:day|night)\b|night\b)/i
  const rest = s.text.replaceAll(MARK, ' ').trim()
  if (misheard.test(context) && /^(?:$|(?:with|for|at)\b)/i.test(rest))
    return { ...parseQuickEvent(context.replace(misheard, 'add '), opts), text: text.trim() }
  const personIds = takePeople(s, people)
  const title = finishTitle(s.text)
  if (!title) check.add('title')

  return {
    text: text.trim(),
    title,
    personIds,
    date: date.toISODate()!,
    endDate: endDate.toISODate()!,
    allDay,
    startMin,
    endMin,
    location,
    recurrence:
      recurrence?.freq === 'weekly' && !recurrence.byWeekdays
        ? { ...recurrence, byWeekdays: [date.weekday - 1] }
        : recurrence,
    check: [...check]
  }
}
