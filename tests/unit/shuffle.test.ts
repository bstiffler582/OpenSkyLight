import { describe, expect, it } from 'vitest'
import { shuffled } from '../../src/shared/shuffle'

describe('shuffled', () => {
  it('returns every item once and leaves the input alone', () => {
    const input = ['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg']
    const out = shuffled(input)
    expect([...out].sort()).toEqual(input)
    expect(input).toEqual(['a.jpg', 'b.jpg', 'c.jpg', 'd.jpg', 'e.jpg'])
  })

  it('follows the random source', () => {
    // always picking index 0 rotates the first item to the end, step by step
    expect(shuffled([1, 2, 3, 4], () => 0)).toEqual([2, 3, 4, 1])
    // picking the last index every time leaves the order unchanged
    expect(shuffled([1, 2, 3, 4], () => 0.999)).toEqual([1, 2, 3, 4])
  })

  it('does not start with the same photo every time', () => {
    const photos = Array.from({ length: 10 }, (_, i) => `p${i}.jpg`)
    const firsts = new Set(Array.from({ length: 200 }, () => shuffled(photos)[0]))
    expect(firsts.size).toBeGreaterThan(5)
  })

  it('handles empty and single lists', () => {
    expect(shuffled([])).toEqual([])
    expect(shuffled(['only.jpg'])).toEqual(['only.jpg'])
  })
})
