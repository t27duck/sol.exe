import { describe, expect, it } from 'vitest'
import { createCard, createDeck } from '../../src/engine/deck.js'
import { createPyramid, removeKing, undo as undoPyramid } from '../../src/engine/pyramid.js'
import { createTriPeaks, move, undo as undoTriPeaks } from '../../src/engine/tripeaks.js'
import {
  GATHER_IDS,
  gatheredCascade,
  gatheredOffsets,
  gatheredOrder,
  withGatherPiles,
} from '../../src/games/gather.js'
import { pyramid } from '../../src/games/pyramid.js'
import { tripeaks } from '../../src/games/tripeaks.js'

const layout = () => ({
  cardW: 100,
  cardH: 135,
  gapX: 0,
  fanUp: 0,
  fanDown: 0,
  wasteFan: 0,
  piles: { waste: { x: 300, y: 500 } },
})

describe('gathering the cards for the win', () => {
  it('lays four suit piles across the top, centred', () => {
    const geometry = withGatherPiles(layout(), 1000)
    const xs = GATHER_IDS.map((id) => geometry.piles[id].x)
    const ys = GATHER_IDS.map((id) => geometry.piles[id].y)
    expect(new Set(ys).size).toBe(1)
    expect(xs).toEqual([...xs].sort((a, b) => a - b))
    // Centred: as much room left of the first pile as right of the last.
    expect(xs[0]).toBeCloseTo(1000 - (xs[3] + 100))
  })

  it('sends each card to its own suit pile', () => {
    const geometry = withGatherPiles(layout(), 1000)
    const cards = [createCard(5, 'H', true), createCard(9, 'S', true)]
    const [heart, spade] = gatheredOffsets(geometry, 'waste', cards)
    expect({ x: 300 + heart.x, y: 500 + heart.y }).toEqual(geometry.piles['gather-H'])
    expect({ x: 300 + spade.x, y: 500 + spade.y }).toEqual(geometry.piles['gather-S'])
  })

  it('stacks Kings on top and launches them first, one from each suit in turn', () => {
    const deck = createDeck()
    expect(gatheredOrder(deck).slice(-4).map((id) => id[0])).toEqual(['K', 'K', 'K', 'K'])
    const launch = gatheredCascade(deck)
    expect(launch.slice(0, 4).map((card) => card.id)).toEqual(['KS', 'KH', 'KC', 'KD'])
    expect(launch.slice(4, 8).every((card) => card.rank === 12)).toBe(true)
    expect(launch.at(-1)?.rank).toBe(1)
  })
})

describe('winning with cards left in the stock', () => {
  it('turns them face up in Pyramid, and back down when the win is undone', () => {
    const state = createPyramid({ gameNumber: 1 })
    state.pyramid = state.pyramid.map(() => [])
    state.pyramid[0] = [createCard(13, 'S', true)]
    expect(state.stock.some((card) => !card.faceUp)).toBe(true)

    removeKing(state, 't0')
    expect(state.status).toBe('won')
    expect(state.stock.every((card) => card.faceUp)).toBe(true)
    expect(pyramid.stackOrder?.(state)).toHaveLength(pyramid.allCards(state).length)

    undoPyramid(state)
    expect(state.status).toBe('playing')
    expect(state.stock.every((card) => !card.faceUp)).toBe(true)
    expect(pyramid.stackOrder?.(state)).toBeNull()
  })

  it('turns them face up in TriPeaks, and back down when the win is undone', () => {
    const state = createTriPeaks({ gameNumber: 1 })
    state.peaks = state.peaks.map(() => [])
    const top = /** @type {import('../../src/engine/deck.js').Card} */ (state.waste.at(-1))
    state.peaks[18] = [createCard(top.rank === 13 ? 12 : /** @type {any} */ (top.rank + 1), top.suit === 'S' ? 'H' : 'S', true)]

    move(state, 't18')
    expect(state.status).toBe('won')
    expect(state.stock.every((card) => card.faceUp)).toBe(true)
    expect(tripeaks.cascadeCards(state).length).toBeGreaterThan(1)

    undoTriPeaks(state)
    expect(state.status).toBe('playing')
    expect(state.stock.every((card) => !card.faceUp)).toBe(true)
  })
})
