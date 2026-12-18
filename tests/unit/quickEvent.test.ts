import { describe, expect, it } from 'vitest'
import { DateTime } from 'luxon'
import { parseQuickEvent, type QuickEventDraft } from '../../src/shared/quickEvent'

// Wednesday, 3:00pm
const NOW = DateTime.fromISO('2026-06-10T15:00', { zone: 'America/Chicago' })
const PEOPLE = [
  { id: 'tommy', name: 'Tommy' },
  { id: 'emma', name: 'Emma' },
  { id: 'james', name: 'James' },
  { id: 'sue', name: 'Grandma Sue' },
  { id: 'mom', name: 'Mom' }
]
const parse = (text: string): QuickEventDraft => parseQuickEvent(text, { people: PEOPLE, now: NOW })
const t = (h: number, m = 0): number => h * 60 + m

describe('quick event: whole sentences', () => {
  it('reads a dinner with guests', () => {
    expect(parse('add a dinner event with Tim and Sue tomorrow at 8pm')).toEqual({
      text: 'add a dinner event with Tim and Sue tomorrow at 8pm',
      title: 'Dinner with Tim and Sue',
      personIds: [],
      date: '2026-06-11',
      endDate: '2026-06-11',
      allDay: false,
      startMin: t(20),
      endMin: t(21),
      location: '',
      recurrence: null,
      check: []
    })
  })
  it("reads a family member's practice, with 'at' misheard as 'and'", () => {
    expect(parse("add Tommy's baseball practice Saturday and 9:30am")).toMatchObject({
      title: 'Baseball practice',
      personIds: ['tommy'],
      date: '2026-06-13',
      startMin: t(9, 30),
      endMin: t(10, 30),
      check: []
    })
  })
  it('works on on-screen keyboard text (Every Word Capital, no apostrophes)', () => {
    expect(
      parse('Add Tommys Baseball Practice Saturday At 9:30am At Riverside Park For Two Hours')
    ).toMatchObject({
      title: 'Baseball Practice',
      personIds: ['tommy'],
      date: '2026-06-13',
      startMin: t(9, 30),
      endMin: t(11, 30),
      location: 'Riverside Park',
      check: []
    })
  })
  it('works on speech-style text', () => {
    expect(parse('Please add a dentist appointment for Emma on July third at two fifteen p.m.')).toMatchObject({
      title: 'Dentist appointment',
      personIds: ['emma'],
      date: '2026-07-03',
      startMin: t(14, 15),
      check: []
    })
  })
  it('accepts any order', () => {
    expect(parse('tomorrow at 3pm soccer game at City Field for James')).toMatchObject({
      title: 'Soccer game',
      personIds: ['james'],
      date: '2026-06-11',
      startMin: t(15),
      location: 'City Field'
    })
  })
})

describe('quick event: dates', () => {
  it.each([
    ['today', '2026-06-10'],
    ['tonight', '2026-06-10'],
    ['tomorrow', '2026-06-11'],
    ['the day after tomorrow', '2026-06-12'],
    ['Friday', '2026-06-12'],
    ['on Sat', '2026-06-13'],
    ['this Wednesday', '2026-06-10'],
    ['a week from Friday', '2026-06-19'],
    ['a week from tomorrow', '2026-06-18'],
    ['Friday next week', '2026-06-19'],
    ['next Monday', '2026-06-15'],
    ['June 20', '2026-06-20'],
    ['June 20th', '2026-06-20'],
    ['June twenty first', '2026-06-21'],
    ['Saturday June 20th', '2026-06-20'],
    ['the 4th of July', '2026-07-04'],
    ['March 2nd', '2027-03-02'],
    ['June 20 2028', '2028-06-20'],
    ['7/4', '2026-07-04'],
    ['7/4/27', '2027-07-04'],
    ['the 15th', '2026-06-15'],
    ['the fifth', '2026-07-05'],
    ['Saturday the 20th', '2026-06-20'],
    ['in two weeks', '2026-06-24'],
    ['in 3 days', '2026-06-13']
  ])('%s', (phrase, date) => {
    expect(parse(`book club ${phrase} at 7pm`)).toMatchObject({
      title: 'Book club',
      date,
      startMin: t(19),
      check: []
    })
  })
  it.each([
    ['next Friday', '2026-06-19'], // some people mean the 12th
    ['Wednesday', '2026-06-17'], // today is Wednesday
    ['next week', '2026-06-17'],
    ['this weekend', '2026-06-13']
  ])('%s is marked as a guess', (phrase, date) => {
    expect(parse(`book club ${phrase} at 7pm`)).toMatchObject({ title: 'Book club', date, check: ['date'] })
  })
  it.each([
    ['yesterday', '2026-06-09'],
    ['the day before yesterday', '2026-06-08'],
    ['two days ago', '2026-06-08'],
    ['a couple of days ago', '2026-06-08'],
    ['a week ago', '2026-06-03'],
    ['3 weeks ago', '2026-05-20'],
    ['a month ago', '2026-05-10'],
    ['last Friday', '2026-06-05'],
    ['last Wednesday', '2026-06-03'],
    ['last Sat', '2026-06-06'],
    ['this past Monday', '2026-06-08'],
    ['Monday last week', '2026-06-01'],
    ['March 2nd 2026', '2026-03-02'],
    ['3/2/26', '2026-03-02']
  ])('%s is in the past', (phrase, date) => {
    expect(parse(`book club ${phrase} at 7pm`)).toMatchObject({ title: 'Book club', date, startMin: t(19), check: [] })
  })
  it.each([
    ['last Monday', '2026-06-08'], // some people mean the 1st
    ['a week ago Friday', '2026-05-29'],
    ['last week', '2026-06-03'],
    ['last weekend', '2026-06-06'],
    ['June 3rd', '2026-06-03'], // just gone, so not next year's
    ['6/3', '2026-06-03'],
    ['the 3rd of June', '2026-06-03']
  ])('%s is in the past, marked as a guess', (phrase, date) => {
    expect(parse(`book club ${phrase} at 7pm`)).toMatchObject({ title: 'Book club', date, check: ['date'] })
  })
  it('reads past evenings, hours and ranges', () => {
    expect(parse('dinner with Karen last night at 8')).toMatchObject({ title: 'Dinner with Karen', date: '2026-06-09', startMin: t(20), check: [] })
    expect(parse('Tommy had a dentist appointment yesterday morning at 9')).toMatchObject({
      title: 'Dentist appointment',
      personIds: ['tommy'],
      date: '2026-06-09',
      startMin: t(9),
      check: []
    })
    expect(parse('nap two hours ago')).toMatchObject({ title: 'Nap', date: '2026-06-10', startMin: t(13), check: [] })
    expect(parse('camping last Friday to Sunday')).toMatchObject({ title: 'Camping', date: '2026-06-05', endDate: '2026-06-07', allDay: true })
    expect(parse('camping June 4 to 7')).toMatchObject({ date: '2026-06-04', endDate: '2026-06-07', allDay: true })
  })
  it('keeps "last" in titles', () => {
    expect(parse('last day of school Friday at 8am')).toMatchObject({ title: 'Last day of school', date: '2026-06-12' })
    expect(parse('last night of camp Friday at 7pm')).toMatchObject({ title: 'Last night of camp', date: '2026-06-12' })
  })
  it('with no date picks the next time that hour comes round', () => {
    expect(parse('book club at 7pm')).toMatchObject({ date: '2026-06-10', check: ['date'] })
    expect(parse('book club at 10am')).toMatchObject({ date: '2026-06-11', check: ['date'] })
  })
  it.each([
    ['beach trip July 3 to 7', 'Beach trip', '2026-07-03', '2026-07-07'],
    ['camping Friday to Sunday', 'Camping', '2026-06-12', '2026-06-14'],
    ['camping from June 30 through July 2', 'Camping', '2026-06-30', '2026-07-02'],
    ['conference Monday for 3 days', 'Conference', '2026-06-15', '2026-06-17']
  ])('%s is an all-day event', (phrase, title, date, endDate) => {
    expect(parse(phrase)).toMatchObject({ title, date, endDate, allDay: true, check: [] })
  })
  it('asks when the date does not exist', () => {
    expect(parse('party February 31 at 7pm').check).toContain('date')
  })
})

describe('quick event: times', () => {
  it.each([
    ['at 8pm', t(20), t(21)],
    ['at 8 p.m.', t(20), t(21)],
    ['8p', t(20), t(21)],
    ['at eight pm', t(20), t(21)],
    ['at nine thirty am', t(9, 30), t(10, 30)],
    ['at 9 30 am', t(9, 30), t(10, 30)],
    ['at half past eight in the morning', t(8, 30), t(9, 30)],
    ['at quarter to nine in the evening', t(20, 45), t(21, 45)],
    ['at noon', t(12), t(13)],
    ['at 14:30', t(14, 30), t(15, 30)],
    ['from 2 to 4pm', t(14), t(16)],
    ['2-4pm', t(14), t(16)],
    ['from 11 to 1pm', t(11), t(13)],
    ['from 9am until noon', t(9), t(12)],
    ['between 2pm and 3:30pm', t(14), t(15, 30)],
    ['at 3pm for an hour and a half', t(15), t(16, 30)],
    ['at 3pm for 45 minutes', t(15), t(15, 45)],
    ['at 3pm for forty five minutes', t(15), t(15, 45)],
    ['at 3pm for half an hour', t(15), t(15, 30)],
    ['at 3pm for two hours', t(15), t(17)],
    ['at 11pm for 3 hours', t(23), t(23, 55)]
  ])('%s', (phrase, startMin, endMin) => {
    expect(parse(`study group Friday ${phrase}`)).toMatchObject({
      title: 'Study group',
      date: '2026-06-12',
      startMin,
      endMin
    })
  })
  it.each([
    ['dinner Friday at 8', t(20)],
    ['breakfast Friday at 7', t(7)],
    ['practice Friday at 9', t(9)],
    ['practice Friday at 4', t(16)],
    ['practice Friday from two to four', t(14)],
    ["practice Friday at 5 o'clock", t(17)],
    ['haircut Friday 10', t(10)],
    ['dentist today at 8', t(20)] // 8am has passed
  ])('%s: guesses am or pm and says so', (phrase, startMin) => {
    expect(parse(phrase)).toMatchObject({ startMin, check: ['time'] })
  })
  it('lets the part of day settle am or pm', () => {
    expect(parse('practice tomorrow morning at 8')).toMatchObject({ title: 'Practice', startMin: t(8), check: [] })
    expect(parse('party tomorrow night at 9')).toMatchObject({ title: 'Party', startMin: t(21), check: [] })
    expect(parse('movie tonight at 7')).toMatchObject({ title: 'Movie', startMin: t(19), check: [] })
  })
  it('asks about the time when there is none', () => {
    expect(parse('dentist Friday')).toMatchObject({
      title: 'Dentist',
      allDay: false,
      startMin: t(9),
      check: ['time']
    })
    expect(parse('dentist Friday afternoon')).toMatchObject({ title: 'Dentist', startMin: t(14), check: ['time'] })
    expect(parse('dinner Friday')).toMatchObject({ title: 'Dinner', startMin: t(18), check: ['time'] })
  })
  it('reads all day and relative times', () => {
    expect(parse('field trip Friday all day')).toMatchObject({ title: 'Field trip', allDay: true, check: [] })
    expect(parse('call the plumber in two hours')).toMatchObject({
      title: 'Call the plumber',
      date: '2026-06-10',
      startMin: t(17),
      check: []
    })
  })
})

describe('quick event: people, places and titles', () => {
  it.each([
    ["Tommy and Emma's swim lessons Friday at 4pm", 'Swim lessons', ['tommy', 'emma']],
    ['Emma has piano Friday at 4pm', 'Piano', ['emma']],
    ['lunch with Mom Friday at 1pm', 'Lunch', ['mom']],
    ['lunch with Mom and Karen Friday at 1pm', 'Lunch with Mom and Karen', ['mom']],
    ["James' recital Friday at 1pm", 'Recital', ['james']],
    ["Tommy's birthday Friday all day", "Tommy's birthday", ['tommy']],
    ['pick up Tommy Friday at 1pm', 'Pick up Tommy', ['tommy']],
    ['Tommy Friday at 1pm', 'Tommy', ['tommy']],
    ['game night for the whole family Friday at 7pm', 'Game night', ['tommy', 'emma', 'james', 'sue', 'mom']],
    ['visit Grandma Friday at 1pm', 'Visit Grandma', ['sue']],
    ['Tommyknockers book club Friday at 1pm', 'Tommyknockers book club', []]
  ])('%s', (phrase, title, personIds) => {
    expect(parse(phrase)).toMatchObject({ title, personIds })
  })
  it.each([
    ["dinner at Luigi's with Tim tomorrow at 7pm", 'Dinner with Tim', "Luigi's"],
    ['dinner tomorrow at 7pm at the pizza place', 'Dinner', 'The pizza place'],
    ['soccer at 12 Oak Street Friday at 5pm', 'Soccer', '12 Oak Street'],
    ['soccer Friday at 5pm', 'Soccer', '']
  ])('%s', (phrase, title, location) => {
    expect(parse(phrase)).toMatchObject({ title, location })
  })
  it.each([
    ['create an event called Wine & Cheese Friday at 6pm', 'Wine & Cheese'],
    ['schedule a meeting with Dr. Lee on Friday at 10am', 'Meeting with Dr. Lee'],
    ['put book club on the calendar for Friday at 7pm', 'Book club'],
    ['get a second opinion Friday at 10am', 'Get a second opinion'],
    ['buy a sun hat Friday at 10am', 'Buy a sun hat'],
    ['May recital Friday at 10am', 'May recital'],
    ['soccer tryouts ages 3 to 5 Friday at 10am', 'Soccer tryouts ages 3 to 5'],
    ['morning yoga Friday at 6am', 'Morning yoga'],
    ['create a new bedtime event for Brady Friday at 9pm', 'Bedtime for Brady'],
    ['create a new bedtime event for Emma Friday at 9pm', 'Bedtime'],
    ['Create New Bedtime Event For Emma Friday At 9pm', 'Bedtime'],
    ['new bedtime event for Emma Friday at 9pm', 'Bedtime'],
    ['add a new dentist appointment for Emma Friday at 9am', 'Dentist appointment'],
    ['make a new swim practice event Friday at 9am', 'Swim practice'],
    ['add another swim practice event Friday at 9am', 'Swim practice'],
    ['add a new event for Emma called Bedtime Friday at 9pm', 'Bedtime'],
    ['add a new event Friday at 9pm called Bedtime', 'Bedtime'],
    ['add an event for Friday at 9pm, bedtime', 'Bedtime'],
    ['tour the new school Friday at 9am', 'Tour the new school'],
    ["add a New Year's event Friday at 9pm", "New Year's"],
    ["New Year's planning Friday at 6am", "New Year's planning"]
  ])('%s', (phrase, title) => {
    expect(parse(phrase)).toMatchObject({ title, date: '2026-06-12', check: [] })
  })
  it('asks for a title when there is none', () => {
    expect(parse('add an event tomorrow at 8pm')).toMatchObject({ title: '', date: '2026-06-11', check: ['title'] })
    expect(parse('')).toMatchObject({ title: '', check: ['time', 'date', 'title'] })
  })
})

describe('quick event: repeats', () => {
  it.each([
    ['piano every Tuesday at 4pm', { freq: 'weekly', byWeekdays: [1] }, '2026-06-16'],
    ['piano every Monday and Wednesday at 4pm', { freq: 'weekly', byWeekdays: [0, 2] }, '2026-06-10'],
    ['piano every other Friday at 4pm', { freq: 'weekly', interval: 2, byWeekdays: [4] }, '2026-06-12'],
    ['piano every weekday at 8am', { freq: 'weekly', byWeekdays: [0, 1, 2, 3, 4] }, '2026-06-11'],
    ['piano every week starting Friday at 4pm', { freq: 'weekly', byWeekdays: [4] }, '2026-06-12'],
    ['piano every day starting tomorrow at 4pm', { freq: 'daily' }, '2026-06-11']
  ])('%s', (phrase, recurrence, date) => {
    expect(parse(phrase)).toMatchObject({ title: 'Piano', recurrence, date, check: [] })
  })
})

describe('quick event: as speech engines write it', () => {
  it.each([
    ['Vet appointment Monday at 11.45 a.m.', t(11, 45), t(12, 45)],
    ['Vet appointment Monday from 9.30 to 10.30am', t(9, 30), t(10, 30)],
    ['School concert Thursday from 6.30 pm to 8 pm', t(18, 30), t(20)],
    ['Vet appointment Monday at eleven: forty five am', t(11, 45), t(12, 45)],
    ['Vet appointment Monday at 9 30 a.m. Yeah.', t(9, 30), t(10, 30)]
  ])('reads the time in "%s"', (text, startMin, endMin) => {
    expect(parse(text)).toMatchObject({ startMin, endMin, location: '', check: [] })
  })

  it.each([
    ["At James's School concert next Thursday from 6:30 p.m. to 8 pm.", 'School concert', ['james'], ''],
    ['At a birthday party for Emma on the 21st at noon.', 'Birthday party', ['emma'], ''],
    ['At a dinner event with Tim and Sue tomorrow at 8 p.m.', 'Dinner with Tim and Sue', [], ''],
    ["At Tommy's baseball practice Saturday at 9:30 a.m. at Riverside Park.", 'Baseball practice', ['tommy'], 'Riverside Park']
  ])('takes "at" as "add" in "%s"', (text, title, personIds, location) => {
    expect(parse(text)).toMatchObject({ title, personIds, location, text })
  })

  it.each([
    ['At 5pm dinner with Bob on Friday', 'Dinner with Bob', t(17), ''],
    ['At 8 with Bob on Friday', 'With Bob', t(8), ''],
    ['At noon lunch with Bob on Friday', 'Lunch with Bob', t(12), ''],
    ['Dinner at the lake house Friday at 6pm', 'Dinner', t(18), 'The lake house'],
    ['Meet Bob at 6pm Friday at Riverside Park', 'Meet Bob', t(18), 'Riverside Park']
  ])('keeps "at" for times and places in "%s"', (text, title, startMin, location) => {
    expect(parse(text)).toMatchObject({ title, startMin, location })
  })
  it('keeps a place said first', () => {
    expect(parse('At Riverside Park on Saturday baseball practice at 9am')).toMatchObject({
      title: 'Baseball practice',
      location: 'Riverside Park'
    })
  })
})
