/**
 * Decides what a spoken or typed sentence asks for: a timer, something for a
 * list, or (everything else) an event. Plain rules, like quickEvent.ts. A sentence
 * only counts as a list or timer request when it clearly says so, so events are
 * never swallowed by accident.
 */
import type { DateTime } from 'luxon'
import { dropSpeechNoise, parseQuickEvent, type QuickEventDraft } from './quickEvent'
import { parseTimerCommand } from './timer'
import type { ListKind } from './types'

export interface NewList {
  kind: 'createList'
  name: string
  listKind: ListKind
  items: string[]
}

export type QuickAddRequest =
  | { kind: 'event'; draft: QuickEventDraft }
  | { kind: 'timer'; seconds: number; label?: string }
  | { kind: 'addItems'; listId: string; listName: string; items: string[] }
  | NewList
  /** understood, but something is missing; `fix` is what would probably help */
  | { kind: 'problem'; message: string; fix?: NewList }

interface KnownList {
  id: string
  name: string
  kind: ListKind
}

const capitalize = (t: string): string => t && t[0].toUpperCase() + t.slice(1)

/** Stand-ins for separators inside quotes, so 'mac and cheese' stays one item. */
const COMMA = '\u0001'
const AND = '\u0002'

function normalize(raw: string): string {
  const protect = (_m: string, before: string, inner: string): string =>
    before + inner.trim().replace(/,/g, COMMA).replace(/\sand\s/gi, AND)
  return dropSpeechNoise(raw)
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/()"([^"]+)"/g, protect)
    .replace(/(^|[\s,:])'([^']+)'(?=[\s,.]|$)/g, protect)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/^(?:(?:hey|ok|okay|please|can you|could you|would you|let's)[\s,]+)+/i, '')
    .replace(/[\s,]+please$/i, '')
    // "add" heard as "at": "at milk to the grocery list"
    .replace(/^at\s+(?=\D.*\sto\s(?:.*\s)?list$)/i, 'add ')
}

const restore = (t: string): string => t.replaceAll(COMMA, ',').replaceAll(AND, ' and ')

/** "ketchup, mustard and pickles" → three items */
export function splitItems(text: string): string[] {
  // with commas, only the last "and" separates: "mac and cheese, milk and eggs"
  const chunks = text.split(',')
  const last = chunks.pop()!
  return [...chunks, ...last.split(/\s+and\s+|^\s*and\s+/i)]
    .map((item) => item.trim().replace(/^(?:and|some|an?|the)\s+/i, ''))
    .map((item) => capitalize(restore(item).trim()))
    .filter(Boolean)
}

// --- timers -------------------------------------------------------------------

function parseTimer(text: string): QuickAddRequest | null {
  if (!/\b(?:timers?|countdown)\b/i.test(text)) return null
  const asked = /^(?:set|start|begin|run)\b/i.test(text)
  const other = /^(?:(?:add|create|make|new|an?|the|another|\d[\d.]*|half|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty|forty|sixty|ninety|timer|countdown)\b)/i
  if (!asked && !other.test(text)) return null
  const plain = text
    // "1.5 hour" → seconds; the parser below only knows whole numbers
    .replace(/(\d*\.\d+)[\s-]*(hour|hr|minute|min)s?\b/gi, (_m, n: string, unit: string) =>
      `${Math.round(Number(n) * (/^h/i.test(unit) ? 3600 : 60))} seconds`
    )
    .replace(/\b(?:another|begin|run|quick)\b/gi, ' ')
  const timer = parseTimerCommand(plain)
  if (timer) return { kind: 'timer', ...timer }
  return asked ? { kind: 'problem', message: 'How long should the timer be? Try “set a 5 minute timer”, up to 24 hours.' } : null
}

// --- lists --------------------------------------------------------------------

const singular = (w: string): string => w.replace(/ies$/, 'y').replace(/([^s])s$/, '$1')

/** The words that identify a list: "the Groceries list" → ["grocery"] */
function nameWords(name: string): string[] {
  return restore(name)
    .toLowerCase()
    .replace(/'/g, '')
    .split(/[^\p{L}\d]+/u)
    .filter((w) => w && w !== 'list')
    .map(singular)
}

/** "animal" finds "Animals", "to do" finds "To-Do". `loose` also allows part of a name. */
function findList(said: string, lists: KnownList[], loose: boolean): KnownList | null {
  const words = nameWords(said)
  if (words.length === 0) return null
  const exact = lists.find((l) => nameWords(l.name).join('') === words.join(''))
  if (exact || !loose) return exact ?? null
  const only = (matches: KnownList[]): KnownList | null => (matches.length === 1 ? matches[0] : null)
  return (
    only(lists.filter((l) => words.every((w) => nameWords(l.name).includes(w)))) ??
    // "the shopping list" is the grocery list, whatever it's called
    (/^(?:shopping|grocery)$/.test(words.join('')) ? only(lists.filter((l) => l.kind === 'grocery')) : null)
  )
}

function newList(name: string, hint: string, items: string[]): NewList {
  const about = `${name} ${hint}`
  const listKind = /\b(?:grocer|shopping|food|supermarket)/i.test(about)
    ? 'grocery'
    : /\b(?:to[\s-]?do|tasks?|packing)\b/i.test(about)
      ? 'todo'
      : 'custom'
  return { kind: 'createList', name: capitalize(restore(name).trim()), listKind, items }
}

function parseAddItems(text: string, lists: KnownList[]): QuickAddRequest | null {
  const verb = /^(?:add|put|include|write|stick)\s+/i.exec(text)
  const body = verb ? text.slice(verb[0].length) : text

  // "add to the grocery list: milk and eggs"
  const listFirst = verb && /^(?:to|on)\s+(?:(?:the|my|our)\s+)?(.+?)\s+list\s*:?\s+(.+)$/i.exec(body)
  const splits: { said: string; items: string; hasWord: boolean }[] = []
  if (listFirst) splits.push({ said: listFirst[1], items: listFirst[2], hasWord: true })
  else {
    // "send a letter to Bob to the to-do list": try each "to" until a list fits
    for (const m of body.matchAll(/\s(?:to|onto|on|into|in)\s+(?=(?:(?:the|my|our)\s+)?(.+)$)/gi)) {
      const tail = m[1].replace(/^(?:the|my|our)\s+/i, '')
      splits.push({ said: tail.replace(/\s*\blist$/i, ''), items: body.slice(0, m.index), hasWord: /\blist$/i.test(tail) })
    }
  }
  for (const { said, items, hasWord } of splits) {
    // without the word "list" it has to be the list's name exactly ("add milk to Groceries")
    const list = verb || hasWord ? findList(said, lists, hasWord) : null
    if (list && splitItems(items).length > 0)
      return { kind: 'addItems', listId: list.id, listName: list.name, items: splitItems(items) }
  }

  const named = splits.filter((s) => s.hasWord).at(-1)
  if (!verb || !named) return null
  if (named.said) {
    const name = capitalize(restore(named.said))
    return {
      kind: 'problem',
      message: `There’s no “${name}” list yet.`,
      fix: newList(named.said, '', splitItems(named.items))
    }
  }
  // "add milk to the list"
  if (lists.length === 1)
    return { kind: 'addItems', listId: lists[0].id, listName: lists[0].name, items: splitItems(named.items) }
  return { kind: 'problem', message: 'Which list? Try “add milk to the grocery list”.' }
}

function parseCreateList(text: string, lists: KnownList[]): QuickAddRequest | null {
  const m =
    /^(?:(?:add|create|make|start|begin|set up)\s+(?:me\s+|us\s+)?|(?=new\s))(?:(?:an?|another|the|my|our)\s+)?(?:new\s+)?(.*?)\s*\blist(?:\s+(called|named|titled|for)\s+(.+?))?(?:(?:\s*:|\s+(?:with|containing|including|of|that has)|[\s,.;]+(?:(?:and|then|and then)\s+)?(?:add|put|include))\s+(.+))?$/i.exec(
      text
    )
  if (!m) return null
  const [, type, link, rest, items] = m
  const name = !rest ? type : /for/i.test(link) && type ? `${type} list for ${rest}` : rest.replace(/^(?:the|my|our)\s+/i, '')
  if (!name) return { kind: 'problem', message: 'What should the list be called? Try “create a camping list”.' }
  const existing = findList(name, lists, false)
  if (existing)
    return {
      kind: 'problem',
      message: `You already have a list called “${existing.name}”. To add to it, try “add milk to the ${existing.name} list”.`
    }
  // "… and add pants to it"
  const contents = items?.replace(/\s+(?:to|on|onto|in) (?:it|there|(?:the|that) list)$/i, '')
  return newList(name, type, contents ? splitItems(contents) : [])
}

export function parseQuickAdd(
  text: string,
  opts: { people: { id: string; name: string }[]; lists: KnownList[]; now: DateTime }
): QuickAddRequest {
  const s = normalize(text)
  return (
    parseAddItems(s, opts.lists) ??
    parseCreateList(s, opts.lists) ??
    parseTimer(s) ?? { kind: 'event', draft: parseQuickEvent(text, opts) }
  )
}
