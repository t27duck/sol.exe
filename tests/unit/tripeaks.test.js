import { describe, expect, it } from 'vitest'
import { createCard } from '../../src/engine/deck.js'
import {
  ACROSS,
  COVERED_BY,
  DRAW_SCORE,
  LAST_PEAK_BONUS,
  PEAK_BONUS,
  SIZE,
  areNeighbours,
  canMove,
  createTriPeaks,
  draw,
  finalScore,
  forceWin,
  isStuck,
  move,
  undo,
} from '../../src/engine/tripeaks.js'
import { deserializeTriPeaks, serializeTriPeaks } from '../../src/engine/tripeaks-serialize.js'
import { tripeaks as variant } from '../../src/games/tripeaks.js'
import { cursorOn, moveCursor } from '../../src/ui/cursor.js'

const up = (rank, suit) => createCard(rank, suit, true)
const down = (rank, suit) => createCard(rank, suit, false)

/** A game with nothing dealt, so each test lays out exactly the position it needs. */
function emptyGame() {
  const state = createTriPeaks({ gameNumber: 1 })
  state.stock = []
  state.waste = []
  state.peaks = Array.from({ length: SIZE }, () => [])
  return state
}

const snapshot = (state) =>
  JSON.stringify({ stock: state.stock, waste: state.waste, peaks: state.peaks, score: state.score, run: state.run, status: state.status })

describe('the deal', () => {
  it('lays out three peaks of 28 with only the base face up, and starts the waste', () => {
    const state = createTriPeaks({ gameNumber: 4 })
    expect(state.peaks.every((pile) => pile.length === 1)).toBe(true)
    expect(state.peaks.map((pile) => pile[0].faceUp)).toEqual(state.peaks.map((_, i) => i >= 18))
    expect(state.waste).toHaveLength(1)
    expect(state.waste[0].faceUp).toBe(true)
    expect(state.stock).toHaveLength(23)
  })

  it('has each card overlapped by the two below it, and the base by nothing', () => {
    expect(COVERED_BY[0]).toEqual([3, 4])
    expect(COVERED_BY[2]).toEqual([7, 8])
    expect(COVERED_BY[3]).toEqual([9, 10])
    expect(COVERED_BY[5]).toEqual([12, 13])
    expect(COVERED_BY[8]).toEqual([16, 17])
    expect(COVERED_BY[17]).toEqual([26, 27])
    expect(COVERED_BY.slice(18).every((over) => over.length === 0)).toBe(true)
  })

  it('places every card midway over the two that cover it', () => {
    COVERED_BY.forEach((over, position) => {
      if (over.length) expect(ACROSS[position]).toBe((ACROSS[over[0]] + ACROSS[over[1]]) / 2)
    })
  })
})

describe('playing a card', () => {
  it('takes a card one above or below, with King and Ace next to each other', () => {
    expect(areNeighbours(5, 6)).toBe(true)
    expect(areNeighbours(6, 5)).toBe(true)
    expect(areNeighbours(13, 1)).toBe(true)
    expect(areNeighbours(1, 13)).toBe(true)
    expect(areNeighbours(5, 7)).toBe(false)
    expect(areNeighbours(5, 5)).toBe(false)
  })

  it('plays an uncovered card onto the waste and turns up what it frees', () => {
    const state = emptyGame()
    state.waste = [up(9, 'S')]
    state.peaks[17] = [down(4, 'D')]
    state.peaks[26] = [up(10, 'H')]
    state.peaks[27] = [up(8, 'C')]

    expect(canMove(state, 't17')).toBe(false)
    expect(move(state, 't26')).toBe(true)
    expect(state.peaks[17][0].faceUp).toBe(false)
    expect(move(state, 't27')).toBe(false) // 8 on 10: no
    state.waste.push(up(9, 'D'))
    expect(move(state, 't27')).toBe(true)
    expect(state.peaks[17][0].faceUp).toBe(true)
  })

  it('will not play a covered or face-down card', () => {
    const state = emptyGame()
    state.waste = [up(5, 'S')]
    state.peaks[17] = [up(4, 'D')]
    state.peaks[26] = [up(10, 'H')]
    expect(canMove(state, 't17')).toBe(false)
    state.peaks[26] = []
    state.peaks[17][0].faceUp = false
    expect(canMove(state, 't17')).toBe(false)
  })
})

describe('scoring', () => {
  it('scores a run 1, 2, 3, and a turn of the stock costs 5 and starts it again', () => {
    const state = emptyGame()
    state.waste = [up(5, 'S')]
    state.stock = [down(9, 'C')]
    state.peaks[18] = [up(6, 'H')]
    state.peaks[19] = [up(7, 'H')]
    state.peaks[20] = [up(8, 'H')]
    state.peaks[21] = [up(10, 'H')]

    move(state, 't18')
    move(state, 't19')
    move(state, 't20')
    expect(state.score).toBe(1 + 2 + 3)
    draw(state)
    expect(state.run).toBe(0)
    expect(state.score).toBe(1 + 2 + 3 + DRAW_SCORE)
    move(state, 't21')
    expect(state.score).toBe(1 + 2 + 3 + DRAW_SCORE + 1)
  })

  it('pays 15 for each of the first two peaks and 30 for the third', () => {
    const state = emptyGame()
    state.waste = [up(5, 'S')]
    state.peaks[1] = [up(6, 'H')]
    state.peaks[0] = [up(7, 'H')]
    state.peaks[2] = [up(8, 'H')]
    move(state, 't1')
    expect(state.score).toBe(1 + PEAK_BONUS)
    move(state, 't0')
    expect(state.score).toBe(1 + PEAK_BONUS + 2 + PEAK_BONUS)
    move(state, 't2')
    expect(state.score).toBe(1 + PEAK_BONUS + 2 + PEAK_BONUS + 3 + LAST_PEAK_BONUS)
    expect(state.status).toBe('won')
  })

  it('takes 5 off the final score for every card left on the peaks', () => {
    const state = emptyGame()
    state.score = 40
    state.peaks[18] = [up(9, 'H')]
    state.peaks[19] = [up(10, 'H')]
    expect(finalScore(state)).toBe(30)
    state.peaks = state.peaks.map(() => [])
    expect(finalScore(state)).toBe(40)
  })
})

describe('undo', () => {
  it('reverses plays and turns of the stock exactly, run and flips included', () => {
    const state = emptyGame()
    state.waste = [up(9, 'S')]
    state.stock = [down(2, 'C')]
    state.peaks[17] = [down(4, 'D')]
    state.peaks[26] = [up(10, 'H')]
    state.peaks[27] = [up(11, 'C')]
    state.peaks[0] = [down(3, 'C')]

    const before = [snapshot(state)]
    move(state, 't26')
    before.push(snapshot(state))
    move(state, 't27') // turns up 17
    before.push(snapshot(state))
    draw(state)

    for (let i = before.length - 1; i >= 0; i--) {
      expect(undo(state)).toBe(true)
      expect(snapshot(state)).toBe(before[i])
    }
    expect(undo(state)).toBe(false)
  })
})

describe('the end of the game', () => {
  it('is won once all three peaks are clear, and undone with the last card', () => {
    const state = emptyGame()
    state.waste = [up(1, 'S')]
    state.peaks[18] = [up(13, 'S')]
    move(state, 't18')
    expect(state.status).toBe('won')
    undo(state)
    expect(state.status).toBe('playing')
  })

  it('is stuck once the stock is spent and nothing goes on the waste', () => {
    const state = emptyGame()
    state.waste = [up(5, 'S')]
    state.peaks[18] = [up(9, 'H')]
    expect(isStuck(state)).toBe(true)
    state.stock = [down(2, 'C')]
    expect(isStuck(state)).toBe(false)
  })

  it('forceWin puts every card on the waste, uncounted', () => {
    const state = createTriPeaks({ gameNumber: 3 })
    draw(state)
    forceWin(state)
    expect(state.waste).toHaveLength(52)
    expect(state.status).toBe('won')
    expect(state.started).toBe(false)
  })
})

describe('saving', () => {
  it('round-trips a game in progress, run and history included', () => {
    const state = createTriPeaks({ gameNumber: 12, timed: true })
    draw(state)
    state.run = 2
    const restored = deserializeTriPeaks(JSON.parse(JSON.stringify(serializeTriPeaks(state))))
    expect(restored && snapshot(restored)).toBe(snapshot(state))
    expect(restored?.history).toHaveLength(1)
  })

  it('throws away a save missing a card or meant for another game', () => {
    const data = serializeTriPeaks(createTriPeaks({ gameNumber: 12 }))
    expect(deserializeTriPeaks({ ...data, stock: data.stock.slice(1) })).toBeNull()
    expect(deserializeTriPeaks({ ...data, game: 'pyramid' })).toBeNull()
  })
})

describe('the keyboard cursor on the peaks', () => {
  const nav = variant.navigation
  const state = createTriPeaks({ gameNumber: 1 })
  const at = (pile, direction) => moveCursor(state, cursorOn(state, pile, nav), direction, nav).pile

  it('climbs each peak to its own top card', () => {
    // From the base under the right-hand peak, straight up stays on that peak.
    expect(at('t27', 'up')).toBe('t17')
    expect(at('t7', 'up')).toBe('t2')
    expect(at('t3', 'up')).toBe('t0')
  })

  it('reaches the stock and waste from the base', () => {
    expect(at('t21', 'down')).toBe('stock')
    expect(at('t25', 'down')).toBe('waste')
    expect(at('stock', 'right')).toBe('waste')
  })
})
