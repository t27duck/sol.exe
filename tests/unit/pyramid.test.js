import { describe, expect, it } from 'vitest'
import { createCard } from '../../src/engine/deck.js'
import {
  DISCARD_ID,
  DRAW_SCORE,
  MATCH_SCORE,
  RECYCLE_SCORE,
  SIZE,
  canMove,
  canRecycle,
  createPyramid,
  draw,
  forceWin,
  isFree,
  isStuck,
  move,
  positionOf,
  removeKing,
  rowAndPlace,
  undo,
} from '../../src/engine/pyramid.js'
import { deserializePyramid, serializePyramid } from '../../src/engine/pyramid-serialize.js'
import { pyramid as variant } from '../../src/games/pyramid.js'
import { cursorOn, moveCursor } from '../../src/ui/cursor.js'

const up = (rank, suit) => createCard(rank, suit, true)
const down = (rank, suit) => createCard(rank, suit, false)

/** A game with nothing on the table, so each test lays out exactly the position it needs. */
function emptyGame(options = {}) {
  const state = createPyramid({ gameNumber: 1, ...options })
  state.stock = []
  state.waste = []
  state.discard = []
  state.pyramid = Array.from({ length: SIZE }, () => [])
  return state
}

const snapshot = (state) =>
  JSON.stringify({
    stock: state.stock,
    waste: state.waste,
    discard: state.discard,
    pyramid: state.pyramid,
    score: state.score,
    passes: state.passes,
    status: state.status,
  })

describe('the deal', () => {
  it('lays 28 cards face up in a pyramid and keeps 24 back', () => {
    const state = createPyramid({ gameNumber: 5 })
    expect(state.pyramid).toHaveLength(28)
    expect(state.pyramid.every((pile) => pile.length === 1 && pile[0].faceUp)).toBe(true)
    expect(state.stock).toHaveLength(24)
    expect(state.stock.every((card) => !card.faceUp)).toBe(true)
  })

  it('numbers positions row by row', () => {
    expect(positionOf(0, 0)).toBe(0)
    expect(positionOf(6, 0)).toBe(21)
    expect(rowAndPlace(27)).toEqual({ row: 6, place: 6 })
    expect(rowAndPlace(4)).toEqual({ row: 2, place: 1 })
  })
})

describe('free cards', () => {
  it('frees only the base row at the start', () => {
    const state = createPyramid({ gameNumber: 5 })
    const free = state.pyramid.map((_, index) => isFree(state, index))
    expect(free.slice(0, 21).some(Boolean)).toBe(false)
    expect(free.slice(21).every(Boolean)).toBe(true)
  })

  it('frees a card once both cards overlapping it are gone', () => {
    const state = createPyramid({ gameNumber: 5 })
    state.pyramid[21] = []
    expect(isFree(state, 15)).toBe(false)
    state.pyramid[22] = []
    expect(isFree(state, 15)).toBe(true)
  })
})

describe('removing cards', () => {
  it('pairs two free cards that add up to 13', () => {
    const state = emptyGame()
    state.pyramid[21] = [up(6, 'S')]
    state.pyramid[22] = [up(7, 'H')]
    state.pyramid[23] = [up(8, 'H')]
    expect(canMove(state, 't21', 't23')).toBe(false)
    expect(move(state, 't21', 't22')).toBe(true)
    expect(state.discard.map((card) => card.id)).toEqual(['6S', '7H'])
    expect(state.score).toBe(MATCH_SCORE)
  })

  it('pairs a pyramid card with the top of the waste', () => {
    const state = emptyGame()
    state.pyramid[27] = [up(12, 'S')]
    state.waste = [up(1, 'D')]
    expect(move(state, 'waste', 't27')).toBe(true)
    expect(state.waste).toHaveLength(0)
  })

  it('pairs a free card with the card behind it that only it still covers', () => {
    const state = emptyGame()
    // Position 15 is overlapped by 21 and 22; 22 has gone, so only 21 is left on it.
    state.pyramid[15] = [up(6, 'S')]
    state.pyramid[21] = [up(7, 'H')]
    expect(canMove(state, 't21', 't15')).toBe(true)
    expect(move(state, 't21', 't15')).toBe(true)
    expect(state.pyramid[15]).toHaveLength(0)
    expect(state.pyramid[21]).toHaveLength(0)
    undo(state)
    expect(state.pyramid[15][0].id).toBe('6S')
    expect(state.pyramid[21][0].id).toBe('7H')
  })

  it('will not pair a card still covered by another card as well', () => {
    const state = emptyGame()
    state.pyramid[15] = [up(6, 'S')]
    state.pyramid[21] = [up(7, 'H')]
    state.pyramid[22] = [up(2, 'C')]
    expect(canMove(state, 't21', 't15')).toBe(false)
  })

  it('will not pair a card with one covered by some other card', () => {
    const state = emptyGame()
    // 15 is covered only by 22, so 21 -- which does not lie on it -- cannot reach it.
    state.pyramid[15] = [up(6, 'S')]
    state.pyramid[22] = [up(2, 'C')]
    state.pyramid[23] = [up(7, 'H')]
    expect(canMove(state, 't23', 't15')).toBe(false)
  })

  it('does not let the covered card be picked up first', () => {
    const state = emptyGame()
    state.pyramid[15] = [up(6, 'S')]
    state.pyramid[21] = [up(7, 'H')]
    expect(canMove(state, 't15', 't21')).toBe(false)
  })

  it('removes a King on its own', () => {
    const state = emptyGame()
    state.pyramid[21] = [up(13, 'C')]
    state.pyramid[22] = [up(12, 'C')]
    expect(removeKing(state, 't22')).toBe(false)
    expect(removeKing(state, 't21')).toBe(true)
    expect(state.discard.map((card) => card.id)).toEqual(['KC'])
  })

  it('is won once the pyramid is clear, whatever is left in the stock', () => {
    const state = emptyGame()
    state.stock = [down(2, 'S')]
    state.pyramid[0] = [up(13, 'S')]
    removeKing(state, 't0')
    expect(state.status).toBe('won')
    undo(state)
    expect(state.status).toBe('playing')
  })
})

describe('the stock', () => {
  it('turns three cards at a time by default, fanned on the waste', () => {
    const state = createPyramid({ gameNumber: 2 })
    expect(state.drawCount).toBe(3)
    draw(state)
    expect(state.waste).toHaveLength(3)
    expect(state.waste.every((card) => card.faceUp)).toBe(true)
  })

  it('turns one card at a time in draw one, and back over without limit by default', () => {
    const state = createPyramid({ gameNumber: 2, drawCount: 1 })
    for (let i = 0; i < 24; i++) draw(state)
    expect(state.waste).toHaveLength(24)
    for (let pass = 0; pass < 5; pass++) {
      expect(canRecycle(state)).toBe(true)
      draw(state)
      for (let i = 0; i < 24; i++) draw(state)
    }
  })

  it.each([
    [1, 0],
    [3, 2],
  ])('with a limit of %i passes allows %i recycles', (maxPasses, recycles) => {
    const state = createPyramid({ gameNumber: 2, drawCount: 1, maxPasses })
    for (let pass = 0; pass < recycles; pass++) {
      for (let i = 0; i < 24; i++) draw(state)
      expect(draw(state)).toBe(true)
    }
    for (let i = 0; i < 24; i++) draw(state)
    expect(canRecycle(state)).toBe(false)
    expect(draw(state)).toBe(false)
  })
})

describe('scoring', () => {
  it('scores 13 a match, a point off per card turned, and five off a recycle', () => {
    const state = emptyGame({ drawCount: 3 })
    state.stock = [down(2, 'C'), down(3, 'C'), down(4, 'C'), down(5, 'C')]
    state.pyramid[21] = [up(13, 'S')]
    state.pyramid[22] = [up(4, 'H')]

    draw(state) // three cards
    expect(state.score).toBe(3 * DRAW_SCORE)
    draw(state) // the last one
    expect(state.score).toBe(4 * DRAW_SCORE)
    draw(state) // turn the waste back over
    expect(state.score).toBe(4 * DRAW_SCORE + RECYCLE_SCORE)
    removeKing(state, 't21')
    expect(state.score).toBe(4 * DRAW_SCORE + RECYCLE_SCORE + MATCH_SCORE)

    // Below zero is allowed, and undo puts every point back.
    while (undo(state));
    expect(state.score).toBe(0)
  })

  it('may go below zero', () => {
    const state = createPyramid({ gameNumber: 4, drawCount: 1 })
    draw(state)
    expect(state.score).toBe(-1)
  })
})

describe('undo', () => {
  it('turns a three-card draw back as a whole', () => {
    const state = createPyramid({ gameNumber: 6 })
    const before = snapshot(state)
    draw(state)
    undo(state)
    expect(snapshot(state)).toBe(before)
  })

  it('reverses draws, recycles, pairs and Kings exactly', () => {
    const state = emptyGame({ maxPasses: 0, drawCount: 1 })
    state.stock = [down(13, 'D'), down(5, 'S')]
    state.pyramid[21] = [up(8, 'H')]
    state.pyramid[22] = [up(13, 'C')]
    // Something left on the table, so the game is not won halfway through.
    state.pyramid[23] = [up(2, 'S')]

    const before = [snapshot(state)]
    draw(state) // 5S to the waste
    before.push(snapshot(state))
    move(state, 'waste', 't21') // 5 + 8
    before.push(snapshot(state))
    removeKing(state, 't22')
    before.push(snapshot(state))
    draw(state) // KD
    before.push(snapshot(state))
    draw(state) // recycle

    for (let i = before.length - 1; i >= 0; i--) {
      expect(undo(state)).toBe(true)
      expect(snapshot(state)).toBe(before[i])
    }
    expect(undo(state)).toBe(false)
  })
})

describe('the end of the game', () => {
  it('is stuck once the stock is spent and no pair or King is free', () => {
    const state = emptyGame({ maxPasses: 1 })
    state.pyramid[21] = [up(2, 'S')]
    state.pyramid[22] = [up(3, 'S')]
    expect(isStuck(state)).toBe(true)
    state.waste = [up(11, 'H')]
    expect(isStuck(state)).toBe(false)
  })

  it('is not stuck while a card can pair with the one it alone covers', () => {
    const state = emptyGame({ maxPasses: 1 })
    state.pyramid[15] = [up(6, 'S')]
    state.pyramid[21] = [up(7, 'H')]
    expect(isStuck(state)).toBe(false)
  })

  it('is not stuck while the waste can be turned again', () => {
    const state = emptyGame({ maxPasses: 0 })
    state.pyramid[21] = [up(2, 'S')]
    state.waste = [up(3, 'S')]
    expect(isStuck(state)).toBe(false)
  })

  it('forceWin sweeps every card to the discard pile, uncounted', () => {
    const state = createPyramid({ gameNumber: 3 })
    draw(state)
    forceWin(state)
    expect(state.discard).toHaveLength(52)
    expect(state.status).toBe('won')
    expect(state.started).toBe(false)
  })
})

describe('saving', () => {
  it('round-trips a game in progress, undo history included', () => {
    const state = createPyramid({ gameNumber: 8, maxPasses: 3, timed: true })
    draw(state)
    const restored = deserializePyramid(JSON.parse(JSON.stringify(serializePyramid(state))))
    expect(restored && snapshot(restored)).toBe(snapshot(state))
    expect(restored?.maxPasses).toBe(3)
    expect(restored?.drawCount).toBe(3)
    expect(restored?.history).toHaveLength(1)
  })

  it('throws away a save missing a card or meant for another game', () => {
    const data = serializePyramid(createPyramid({ gameNumber: 8 }))
    expect(deserializePyramid({ ...data, stock: data.stock.slice(1) })).toBeNull()
    expect(deserializePyramid({ ...data, game: 'spider' })).toBeNull()
    expect(deserializePyramid(null)).toBeNull()
  })
})

describe('the keyboard cursor on the pyramid', () => {
  const nav = variant.navigation
  const state = createPyramid({ gameNumber: 1 })
  const at = (pile, direction) => moveCursor(state, cursorOn(state, pile, nav), direction, nav).pile

  it('walks along a row and wraps', () => {
    expect(at('t21', 'right')).toBe('t22')
    expect(at('t27', 'right')).toBe('t21')
  })

  it('steps between rows to the nearest card', () => {
    expect(at('t0', 'down')).toMatch(/^t[12]$/)
    expect(at('t4', 'up')).toMatch(/^t[12]$/)
    expect(at('t21', 'down')).toBe('t21')
    expect(at('t24', 'up')).toMatch(/^t1[5-9]|t20$/)
  })

  it('finds the corner piles along the top row with the peak', () => {
    expect(at('t0', 'left')).toBe('waste')
    expect(at('waste', 'left')).toBe('stock')
    expect(at('t0', 'right')).toBe(DISCARD_ID)
    expect(at('stock', 'down')).toMatch(/^t[12]$/)
  })
})
