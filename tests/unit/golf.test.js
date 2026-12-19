import { describe, expect, it } from 'vitest'
import { createCard } from '../../src/engine/deck.js'
import {
  COLUMNS,
  areNeighbours,
  canMove,
  canRecycle,
  createGolf,
  draw,
  drawRefusal,
  forceWin,
  isStuck,
  move,
  undo,
} from '../../src/engine/golf.js'
import { deserializeGolf, serializeGolf } from '../../src/engine/golf-serialize.js'
import { golf as variant, golfLayout } from '../../src/games/golf.js'
import { cursorOn, moveCursor } from '../../src/ui/cursor.js'

const up = (rank, suit) => createCard(rank, suit, true)
const down = (rank, suit) => createCard(rank, suit, false)

/** A game with nothing dealt, so each test lays out exactly the position it needs. */
function emptyGame(options = {}) {
  const state = createGolf({ gameNumber: 1, ...options })
  state.stock = []
  state.waste = []
  state.tableau = Array.from({ length: COLUMNS }, () => [])
  return state
}

const snapshot = (state) =>
  JSON.stringify({
    stock: state.stock,
    waste: state.waste,
    tableau: state.tableau,
    passes: state.passes,
    status: state.status,
  })

describe('the deal', () => {
  it('lays out seven columns of five face up, a card on the waste and the rest in the stock', () => {
    const state = createGolf({ gameNumber: 7 })
    expect(state.tableau).toHaveLength(7)
    expect(state.tableau.every((column) => column.length === 5)).toBe(true)
    expect(state.tableau.flat().every((card) => card.faceUp)).toBe(true)
    expect(state.waste).toHaveLength(1)
    expect(state.waste[0].faceUp).toBe(true)
    expect(state.stock).toHaveLength(16)
    expect(state.stock.some((card) => card.faceUp)).toBe(false)
    expect(state.score).toBe(35)
  })

  it('deals the same game for the same number', () => {
    expect(snapshot(createGolf({ gameNumber: 99 }))).toBe(snapshot(createGolf({ gameNumber: 99 })))
  })

  it('goes through the deck once unless told otherwise', () => {
    expect(createGolf().maxPasses).toBe(1)
    expect(createGolf({ maxPasses: 3 }).maxPasses).toBe(3)
    expect(createGolf({ maxPasses: 0 }).maxPasses).toBe(0)
  })
})

describe('playing a card', () => {
  it('takes a card one above or below, King and Ace only next to each other with wrapping', () => {
    expect(areNeighbours(5, 6, false)).toBe(true)
    expect(areNeighbours(6, 5, false)).toBe(true)
    expect(areNeighbours(5, 7, false)).toBe(false)
    expect(areNeighbours(13, 1, false)).toBe(false)
    expect(areNeighbours(13, 12, false)).toBe(true)
    expect(areNeighbours(13, 1, true)).toBe(true)
    expect(areNeighbours(1, 13, true)).toBe(true)
  })

  it('plays only the last card of a column onto the waste', () => {
    const state = emptyGame()
    state.waste = [up(9, 'S')]
    state.tableau[0] = [up(8, 'D'), up(3, 'H')]
    state.tableau[1] = [up(4, 'C'), up(10, 'H')]
    expect(canMove(state, 't0')).toBe(false)
    expect(variant.canTake(state, 't1', 2)).toBe(false)
    expect(move(state, 't1')).toBe(true)
    expect(state.waste.at(-1)?.id).toBe('10H')
    expect(state.tableau[1].map((card) => card.id)).toEqual(['4C'])
    expect(state.score).toBe(3)
    expect(state.started).toBe(true)
  })

  it('will not go round the corner unless the game was dealt with wrapping', () => {
    const plain = emptyGame()
    plain.waste = [up(13, 'S')]
    plain.tableau[0] = [up(1, 'H')]
    expect(canMove(plain, 't0')).toBe(false)

    const wrapped = emptyGame({ wrap: true })
    wrapped.waste = [up(13, 'S')]
    wrapped.tableau[0] = [up(1, 'H')]
    expect(canMove(wrapped, 't0')).toBe(true)
  })

  it('lets nothing onto a King when the game was dealt with Kings blocking', () => {
    const open = emptyGame()
    open.waste = [up(13, 'S')]
    open.tableau[0] = [up(12, 'H')]
    expect(canMove(open, 't0')).toBe(true)

    const blocked = emptyGame({ kingsBlock: true, wrap: true })
    blocked.waste = [up(13, 'S')]
    blocked.tableau[0] = [up(12, 'H')]
    blocked.tableau[1] = [up(1, 'D')]
    expect(canMove(blocked, 't0')).toBe(false)
    expect(canMove(blocked, 't1')).toBe(false)
    expect(isStuck(blocked)).toBe(true)

    // A King itself still plays, onto a Queen -- or with wrapping, an Ace.
    blocked.waste = [up(1, 'C')]
    blocked.tableau[2] = [up(13, 'H')]
    expect(canMove(blocked, 't2')).toBe(true)
  })

  it('wins when every column is clear, scoring minus the cards left in the stock', () => {
    const state = emptyGame()
    state.waste = [up(5, 'S')]
    state.stock = [down(2, 'C'), down(9, 'D'), down(11, 'H')]
    state.tableau[3] = [up(6, 'H')]
    expect(move(state, 't3')).toBe(true)
    expect(state.status).toBe('won')
    expect(state.score).toBe(-3)
    expect(state.stock.every((card) => card.faceUp)).toBe(true)

    expect(undo(state)).toBe(true)
    expect(state.status).toBe('playing')
    expect(state.score).toBe(1)
    expect(state.stock.some((card) => card.faceUp)).toBe(false)
  })
})

describe('the stock', () => {
  it('turns one card face up onto the waste, and undo puts it back', () => {
    const state = emptyGame()
    state.waste = [up(5, 'S')]
    state.stock = [down(2, 'C'), down(9, 'D')]
    state.tableau[0] = [up(12, 'H')]
    const before = snapshot(state)
    expect(draw(state)).toBe(true)
    expect(state.waste.at(-1)?.id).toBe('9D')
    expect(state.waste.at(-1)?.faceUp).toBe(true)
    expect(undo(state)).toBe(true)
    expect(snapshot(state)).toBe(before)
  })

  it('cannot be turned back over in a game of one pass, and says why', () => {
    const state = emptyGame()
    state.waste = [up(5, 'S'), up(8, 'D')]
    state.tableau[0] = [up(12, 'H')]
    expect(canRecycle(state)).toBe(false)
    expect(draw(state)).toBe(false)
    expect(drawRefusal(state)).toMatch(/No more passes/)
    expect(isStuck(state)).toBe(true)
  })

  it('turns the waste back over, all but its top card, as many times as allowed', () => {
    const state = emptyGame({ maxPasses: 3 })
    state.waste = [up(2, 'C'), up(9, 'D'), up(5, 'S')]
    state.tableau[0] = [up(12, 'H')]
    const before = snapshot(state)
    expect(isStuck(state)).toBe(false)

    expect(draw(state)).toBe(true)
    expect(state.waste.map((card) => card.id)).toEqual(['5S'])
    expect(state.stock.every((card) => !card.faceUp)).toBe(true)
    expect(state.passes).toBe(1)
    // The next card turned is the first that was played on the waste, as a real deck would go.
    expect(draw(state)).toBe(true)
    expect(state.waste.at(-1)?.id).toBe('2C')

    expect(undo(state)).toBe(true)
    expect(undo(state)).toBe(true)
    expect(snapshot(state)).toBe(before)

    draw(state)
    draw(state)
    draw(state) // the stock is empty again
    expect(draw(state)).toBe(true) // and the third pass begins
    expect(state.passes).toBe(2)
    state.stock = []
    expect(canRecycle(state)).toBe(false)
  })

  it('has no limit when the game was dealt with unlimited passes', () => {
    const state = emptyGame({ maxPasses: 0 })
    state.waste = [up(2, 'C'), up(5, 'S')]
    state.tableau[0] = [up(12, 'H')]
    for (let pass = 0; pass < 10; pass++) {
      expect(draw(state)).toBe(true) // recycle
      expect(draw(state)).toBe(true) // turn the one card
    }
    expect(state.passes).toBe(10)
  })
})

describe('saving', () => {
  it('reads back what it wrote, history included', () => {
    const state = createGolf({ gameNumber: 12, wrap: true, kingsBlock: true, maxPasses: 3 })
    draw(state)
    draw(state)
    const restored = /** @type {import('../../src/engine/golf.js').GolfState} */ (
      deserializeGolf(JSON.parse(JSON.stringify(serializeGolf(state))))
    )
    expect(restored).not.toBeNull()
    expect(snapshot(restored)).toBe(snapshot(state))
    expect(restored.wrap).toBe(true)
    expect(restored.kingsBlock).toBe(true)
    expect(restored.maxPasses).toBe(3)
    expect(undo(restored)).toBe(true)
    expect(restored.stock).toHaveLength(15)
  })

  it('refuses a snapshot that is not a whole pack, or not Golf', () => {
    const saved = serializeGolf(createGolf({ gameNumber: 3 }))
    expect(deserializeGolf({ ...saved, stock: saved.stock.slice(1) })).toBeNull()
    expect(deserializeGolf({ ...saved, game: 'tripeaks' })).toBeNull()
    expect(deserializeGolf({ ...saved, version: 99 })).toBeNull()
    expect(deserializeGolf(null)).toBeNull()
  })
})

describe('the variant', () => {
  it('keeps the lowest score as the best', () => {
    expect(variant.lowScoreWins).toBe(true)
  })

  it('puts the stock and waste under the columns, the count beneath the stock', () => {
    const layout = golfLayout(1000, 700)
    const panel = /** @type {NonNullable<typeof layout.panel>} */ (layout.panel)
    expect(layout.piles.stock.y).toBeGreaterThan(layout.piles.t0.y + layout.cardH + 4 * layout.fanUp)
    expect(layout.piles.stock.x).toBe(layout.piles.t0.x)
    expect(layout.piles.waste.x).toBeGreaterThan(layout.piles.stock.x + layout.cardW)
    expect(panel.y).toBe(layout.piles.stock.y + layout.cardH)
    expect(panel.y + panel.height).toBeLessThanOrEqual(700)
    expect(layout.piles.t6.x + layout.cardW).toBeLessThanOrEqual(1000)
  })

  it('fits a phone held either way up', () => {
    for (const [width, height] of [
      [390, 700],
      [800, 360],
    ]) {
      const layout = golfLayout(width, height)
      const panel = /** @type {NonNullable<typeof layout.panel>} */ (layout.panel)
      expect(layout.piles.t6.x + layout.cardW).toBeLessThanOrEqual(width)
      expect(panel.y + panel.height).toBeLessThanOrEqual(height + 0.001)
    }
  })

  it('moves the keyboard cursor between the columns and the row beneath them', () => {
    const state = createGolf({ gameNumber: 5 })
    const nav = variant.navigation
    let cursor = cursorOn(state, 't1', nav)
    cursor = moveCursor(state, cursor, 'down', nav)
    expect(cursor.pile).toBe('waste')
    cursor = moveCursor(state, cursor, 'up', nav)
    expect(cursor.pile).toBe('t1')
  })

  it('wins straight away from the debug shortcut, without counting the game', () => {
    const state = createGolf({ gameNumber: 2 })
    forceWin(state)
    expect(state.status).toBe('won')
    expect(state.started).toBe(false)
    expect(variant.allCards(state)).toHaveLength(52)
  })
})
