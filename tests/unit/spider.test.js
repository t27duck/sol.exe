import { describe, expect, it } from 'vitest'
import { createCard } from '../../src/engine/deck.js'
import {
  STARTING_SCORE,
  SUIT_SCORE,
  canMove,
  createSpider,
  createSpiderDeck,
  deal,
  dealRefusal,
  forceWin,
  isStuck,
  isWon,
  move,
  undo,
} from '../../src/engine/spider.js'
import { deserializeSpider, serializeSpider } from '../../src/engine/spider-serialize.js'

const up = (rank, suit, copy = 0) => createCard(rank, suit, true, copy)
const down = (rank, suit, copy = 0) => createCard(rank, suit, false, copy)

/** A King-to-`low` run of one suit, face up, as it would sit in a column. */
const run = (suit, low = 1, copy = 0) =>
  Array.from({ length: 14 - low }, (_, i) => up(13 - i, suit, copy))

/** A game with an empty table, so each test can lay out exactly the position it needs. */
function emptyGame(options = {}) {
  const state = createSpider({ gameNumber: 1, ...options })
  state.stock = []
  state.tableau = Array.from({ length: 10 }, () => [])
  state.foundations = Array.from({ length: 8 }, () => [])
  return state
}

const snapshot = (state) =>
  JSON.stringify({
    stock: state.stock,
    tableau: state.tableau,
    foundations: state.foundations,
    score: state.score,
    status: state.status,
  })

describe('the pack', () => {
  it.each(/** @type {const} */ ([1, 2, 4]))('has 104 distinct cards from %i suit(s)', (suits) => {
    const deck = createSpiderDeck(suits)
    expect(deck).toHaveLength(104)
    expect(new Set(deck.map((card) => card.id)).size).toBe(104)
    expect(new Set(deck.map((card) => card.suit)).size).toBe(suits)
  })
})

describe('the deal', () => {
  it('lays out 54 cards over ten columns and keeps 50 back', () => {
    const state = createSpider({ gameNumber: 7, suits: 4 })
    expect(state.tableau.map((column) => column.length)).toEqual([6, 6, 6, 6, 5, 5, 5, 5, 5, 5])
    expect(state.stock).toHaveLength(50)
    for (const column of state.tableau) {
      expect(column.map((card) => card.faceUp)).toEqual(column.map((_, i) => i === column.length - 1))
    }
    expect(state.score).toBe(STARTING_SCORE)
  })

  it('is the same deal for the same game number', () => {
    expect(snapshot(createSpider({ gameNumber: 42 }))).toBe(snapshot(createSpider({ gameNumber: 42 })))
  })

  it('falls back to one suit for a difficulty it does not offer', () => {
    expect(createSpider({ gameNumber: 1, suits: /** @type {any} */ (3) }).suits).toBe(1)
  })
})

describe('moves', () => {
  it('puts any card on one a rank higher, whatever the suit', () => {
    const state = emptyGame()
    state.tableau[0] = [up(9, 'H')]
    state.tableau[1] = [up(10, 'S')]
    expect(canMove(state, 't0', 't1')).toBe(true)
    state.tableau[1] = [up(11, 'S')]
    expect(canMove(state, 't0', 't1')).toBe(false)
  })

  it('only moves a run of one suit together', () => {
    const state = emptyGame()
    state.tableau[0] = [up(9, 'S'), up(8, 'S')]
    state.tableau[1] = [up(9, 'H'), up(8, 'S')]
    state.tableau[2] = [up(10, 'D')]
    expect(canMove(state, 't0', 't2', 2)).toBe(true)
    expect(canMove(state, 't1', 't2', 2)).toBe(false)
    expect(canMove(state, 't1', 't2', 1)).toBe(false)
  })

  it('lets anything into an empty column', () => {
    const state = emptyGame()
    state.tableau[0] = [up(4, 'S')]
    expect(canMove(state, 't0', 't1')).toBe(true)
  })

  it('turns up the card a move uncovers and costs a point', () => {
    const state = emptyGame()
    state.tableau[0] = [down(2, 'S'), up(9, 'S')]
    state.tableau[1] = [up(10, 'H')]
    expect(move(state, 't0', 't1')).toBe(true)
    expect(state.tableau[0][0].faceUp).toBe(true)
    expect(state.score).toBe(STARTING_SCORE - 1)
  })

  it('takes a finished suit off the table and scores it', () => {
    const state = emptyGame()
    state.tableau[0] = [down(5, 'H'), ...run('S', 2)]
    state.tableau[1] = [up(1, 'S')]
    expect(move(state, 't1', 't0')).toBe(true)
    expect(state.tableau[0]).toHaveLength(1)
    expect(state.tableau[0][0].faceUp).toBe(true)
    expect(state.foundations[0]).toHaveLength(13)
    expect(state.foundations[0].at(-1)?.rank).toBe(13)
    expect(state.score).toBe(STARTING_SCORE - 1 + SUIT_SCORE)
  })
})

describe('dealing from the stock', () => {
  it('puts a card face up on every column', () => {
    const state = createSpider({ gameNumber: 3 })
    expect(deal(state)).toBe(true)
    expect(state.stock).toHaveLength(40)
    expect(state.tableau.every((column) => column.at(-1)?.faceUp)).toBe(true)
  })

  it('refuses while a column is empty, and says why', () => {
    const state = createSpider({ gameNumber: 3 })
    state.tableau[4] = []
    expect(dealRefusal(state)).toMatch(/Fill every column/)
    expect(deal(state)).toBe(false)
    expect(state.stock).toHaveLength(50)
  })
})

describe('undo', () => {
  it('reverses a move, a deal and a finished suit exactly', () => {
    const state = emptyGame()
    state.stock = Array.from({ length: 10 }, (_, i) => down((i % 13) + 1, 'H', 1))
    state.tableau = Array.from({ length: 10 }, (_, i) => [down(3, 'D', i % 2), up(5 + (i % 3), 'C', i % 2)])
    state.tableau[0] = [down(5, 'H'), ...run('S', 2)]
    state.tableau[1] = [down(6, 'H'), up(1, 'S')]

    const before = [snapshot(state)]
    move(state, 't1', 't0')
    before.push(snapshot(state))
    deal(state)

    undo(state)
    expect(snapshot(state)).toBe(before[1])
    undo(state)
    expect(snapshot(state)).toBe(before[0])
    expect(undo(state)).toBe(false)
  })
})

describe('the end of the game', () => {
  it('is won once all eight suits are finished, and undone with the winning move', () => {
    const state = emptyGame()
    for (let i = 0; i < 7; i++) state.foundations[i] = run('S', 1, i).reverse()
    state.tableau[0] = run('S', 2, 7)
    state.tableau[1] = [up(1, 'S', 7)]
    move(state, 't1', 't0')
    expect(isWon(state)).toBe(true)
    expect(state.status).toBe('won')
    undo(state)
    expect(state.status).toBe('playing')
  })

  it('forceWin finishes every suit and leaves the game uncounted', () => {
    const state = createSpider({ gameNumber: 9, suits: 2 })
    move(state, 't0', 't1')
    forceWin(state)
    expect(isWon(state)).toBe(true)
    expect(state.started).toBe(false)
    for (const pile of state.foundations) {
      expect(pile.map((card) => card.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])
      expect(new Set(pile.map((card) => card.suit)).size).toBe(1)
    }
  })

  it('is stuck only once the stock is spent and nothing can move', () => {
    const state = emptyGame()
    state.tableau = Array.from({ length: 10 }, (_, i) => [up(13, i % 2 ? 'S' : 'H', i)])
    expect(isStuck(state)).toBe(true)
    state.stock = [down(1, 'S')]
    expect(isStuck(state)).toBe(false)
  })

  it('does not count shuttling a whole column into an empty one as a way out', () => {
    const state = emptyGame()
    state.tableau = Array.from({ length: 9 }, (_, i) => [up(13, 'S', i % 8)])
    state.tableau.push([])
    expect(isStuck(state)).toBe(true)
  })
})

describe('saving', () => {
  it('round-trips a game in progress, undo history included', () => {
    const state = createSpider({ gameNumber: 11, suits: 4, timed: true })
    deal(state)
    const restored = deserializeSpider(JSON.parse(JSON.stringify(serializeSpider(state))))
    expect(restored && snapshot(restored)).toBe(snapshot(state))
    expect(restored?.history).toHaveLength(1)
    expect(restored?.suits).toBe(4)
    expect(restored?.timed).toBe(true)
  })

  it('throws away a save missing a card or meant for another game', () => {
    const data = serializeSpider(createSpider({ gameNumber: 11 }))
    expect(deserializeSpider({ ...data, stock: data.stock.slice(1) })).toBeNull()
    expect(deserializeSpider({ ...data, game: 'klondike' })).toBeNull()
    expect(deserializeSpider({ ...data, suits: 4 })).toBeNull()
    expect(deserializeSpider(null)).toBeNull()
  })

  it('keeps the game but drops a malformed undo history', () => {
    const data = serializeSpider(createSpider({ gameNumber: 11 }))
    const restored = deserializeSpider({ ...data, history: [{ kind: 'move', from: 'x' }] })
    expect(restored?.history).toEqual([])
  })
})
