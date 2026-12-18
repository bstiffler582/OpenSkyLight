import { describe, expect, it } from 'vitest'
import { DateTime } from 'luxon'
import { parseQuickAdd, type QuickAddRequest } from '../../src/shared/quickAdd'

const now = DateTime.fromISO('2026-06-10T15:00', { zone: 'America/Chicago' })
const LISTS = [
  { id: 'groceries', name: 'Groceries', kind: 'grocery' as const },
  { id: 'animals', name: 'Animals', kind: 'custom' as const },
  { id: 'todo', name: 'To-Do', kind: 'todo' as const },
  { id: 'costco', name: 'Costco run', kind: 'custom' as const }
]
const parse = (text: string, lists = LISTS): QuickAddRequest =>
  parseQuickAdd(text, { people: [{ id: 'emma', name: 'Emma' }], lists, now })

describe('quick add: list items', () => {
  it.each([
    ["add 'monkeys' to the animal list", 'animals', ['Monkeys']],
    ['Add Monkeys To The Animal List', 'animals', ['Monkeys']],
    ['please add milk, eggs and some bread to the grocery list.', 'groceries', ['Milk', 'Eggs', 'Bread']],
    ['add milk to my shopping list', 'groceries', ['Milk']], // the only grocery list
    ['add milk to Groceries', 'groceries', ['Milk']],
    ['put batteries on the Costco list', 'costco', ['Batteries']],
    ['milk on the grocery list', 'groceries', ['Milk']],
    ['add to the grocery list milk and eggs', 'groceries', ['Milk', 'Eggs']],
    ['add send a letter to Bob to the to do list', 'todo', ['Send a letter to Bob']],
    ['add mac and cheese, milk, and eggs to the grocery list', 'groceries', ['Mac and cheese', 'Milk', 'Eggs']],
    ['add "salt and vinegar chips" and milk to the grocery list', 'groceries', ['Salt and vinegar chips', 'Milk']],
    ["add Emma's shampoo to the grocery list", 'groceries', ["Emma's shampoo"]]
  ])('%s', (text, listId, items) => {
    expect(parse(text)).toMatchObject({ kind: 'addItems', listId, items })
  })
  it('offers to create a list that does not exist', () => {
    expect(parse('add tent and stove to the camping list')).toMatchObject({
      kind: 'problem',
      fix: { kind: 'createList', name: 'Camping', items: ['Tent', 'Stove'] }
    })
  })
  it('asks which list, unless there is only one', () => {
    expect(parse('add milk to the list')).toMatchObject({ kind: 'problem' })
    expect(parse('add milk to the list', [LISTS[1]])).toMatchObject({ kind: 'addItems', listId: 'animals' })
  })
})

describe('quick add: as speech engines write it', () => {
  it.each([
    ['Add milk, eggs and bread to the grocery list. Yeah.', 'groceries', ['Milk', 'Eggs', 'Bread']],
    ['At milk and eggs to the grocery list.', 'groceries', ['Milk', 'Eggs']],
    ['Ad call the plumber to the to-do list', 'todo', ['Call the plumber']]
  ])('%s', (text, listId, items) => {
    expect(parse(text)).toMatchObject({ kind: 'addItems', listId, items })
  })
})

describe('quick add: new lists', () => {
  it.each([
    ['create a new shopping list with ketchup, mustard and pickles', 'Shopping', 'grocery', ['Ketchup', 'Mustard', 'Pickles']],
    ['create a shopping list and add pants and a shirt', 'Shopping', 'grocery', ['Pants', 'Shirt']],
    ['Create a shopping list. Add pants and a shirt.', 'Shopping', 'grocery', ['Pants', 'Shirt']],
    ['create a shopping list, then add pants to it', 'Shopping', 'grocery', ['Pants']],
    ['create a list called Beach Trip and put towels on the list', 'Beach Trip', 'custom', ['Towels']],
    ['make a camping list', 'Camping', 'custom', []],
    ['create a list called Beach Trip with towels and sunscreen', 'Beach Trip', 'custom', ['Towels', 'Sunscreen']],
    ['create a new list for the beach trip', 'Beach trip', 'custom', []],
    ['make a packing list for Denver: coat, boots', 'Packing list for Denver', 'todo', ['Coat', 'Boots']],
    ['new birthday gifts list', 'Birthday gifts', 'custom', []]
  ])('%s', (text, name, listKind, items) => {
    expect(parse(text)).toEqual({ kind: 'createList', name, listKind, items })
  })
  it('needs a name that is not taken', () => {
    expect(parse('create a new list')).toMatchObject({ kind: 'problem' })
    expect(parse('create a new animal list with zebras')).toMatchObject({ kind: 'problem' })
  })
})

describe('quick add: timers', () => {
  it.each([
    ['start a 5 minute timer', 300, undefined],
    ['set a 1 hour timer', 3600, undefined],
    ['Set A One Hour Timer', 3600, undefined],
    ['set a timer for an hour and a half', 5400, undefined],
    ['set a 1.5 hour timer', 5400, undefined],
    ['5-minute timer', 300, undefined],
    ['start another 90 second timer', 90, undefined],
    ['set a pasta timer for 10 minutes', 600, 'Pasta']
  ])('%s', (text, seconds, label) => {
    expect(parse(text)).toEqual({ kind: 'timer', seconds, ...(label ? { label } : {}) })
  })
  it('asks how long', () => {
    expect(parse('set a timer')).toMatchObject({ kind: 'problem' })
  })
})

describe('quick add: everything else is an event', () => {
  it.each([
    ['add a dinner event with Tim and Sue tomorrow at 8pm', 'Dinner with Tim and Sue'],
    ['add dinner on Friday at 6pm', 'Dinner'],
    ['make a guest list Friday at 5pm', 'Make a guest list'],
    ['meeting to discuss guest list Friday at 5pm', 'Meeting to discuss guest list'],
    ['buy a kitchen timer Friday at 5pm', 'Buy a kitchen timer'],
    ['add dentist for Emma Friday at 5pm for 30 minutes', 'Dentist']
  ])('%s', (text, title) => {
    expect(parse(text)).toMatchObject({ kind: 'event', draft: { title } })
  })
})
