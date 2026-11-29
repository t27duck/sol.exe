import { describe, expect, it } from 'vitest'
import { createGame, draw } from '../../src/engine/game.js'
import { cursorOn, firstFaceUp, moveCursor, settle } from '../../src/ui/cursor.js'

const fresh = () => createGame({ gameNumber: 1 })

describe('moveCursor', () => {
  it('walks along a row and wraps at the ends', () => {
    const state = fresh()
    expect(moveCursor(state, cursorOn(state, 't0'), 'left').pile).toBe('t6')
    expect(moveCursor(state, cursorOn(state, 't6'), 'right').pile).toBe('t0')
    expect(moveCursor(state, cursorOn(state, 'waste'), 'right').pile).toBe('f0')
    expect(moveCursor(state, cursorOn(state, 'f3'), 'right').pile).toBe('stock')
  })

  it('lands on the top card of the pile it moves to', () => {
    const state = fresh()
    expect(moveCursor(state, cursorOn(state, 't2'), 'right')).toEqual({ pile: 't3', index: 3, length: 4 })
  })

  it('drops from the top row to the column underneath', () => {
    const state = fresh()
    expect(moveCursor(state, cursorOn(state, 'stock'), 'down').pile).toBe('t0')
    expect(moveCursor(state, cursorOn(state, 'waste'), 'down').pile).toBe('t1')
    expect(moveCursor(state, cursorOn(state, 'f0'), 'down').pile).toBe('t3')
    expect(moveCursor(state, cursorOn(state, 'f3'), 'down').pile).toBe('t6')
  })

  it('climbs from a column to the pile above it, or the nearest one to its left', () => {
    const state = fresh()
    expect(moveCursor(state, cursorOn(state, 't0'), 'up').pile).toBe('stock')
    expect(moveCursor(state, cursorOn(state, 't2'), 'up').pile).toBe('waste')
    expect(moveCursor(state, cursorOn(state, 't5'), 'up').pile).toBe('f2')
  })

  it('reaches up through a face-up run before leaving the column', () => {
    const state = fresh()
    const column = state.tableau[6]
    // Turn the top three cards up, as though the column had been built on.
    column.forEach((card, index) => (card.faceUp = index >= 4))

    let cursor = cursorOn(state, 't6')
    cursor = moveCursor(state, cursor, 'up')
    expect(cursor.index).toBe(5)
    cursor = moveCursor(state, cursor, 'up')
    expect(cursor.index).toBe(4)
    cursor = moveCursor(state, cursor, 'up')
    expect(cursor.pile).toBe('f3')

    let down = { pile: 't6', index: 4, length: column.length }
    down = moveCursor(state, down, 'down')
    expect(down.index).toBe(5)
    down = moveCursor(state, moveCursor(state, down, 'down'), 'down')
    expect(down.index).toBe(6) // the top card is as far down as it goes
  })

  it('stays put going up from the top row', () => {
    const state = fresh()
    const cursor = cursorOn(state, 'f1')
    expect(moveCursor(state, cursor, 'up')).toBe(cursor)
  })

  it('marks an empty pile with index -1', () => {
    const state = fresh()
    expect(cursorOn(state, 'f0')).toEqual({ pile: 'f0', index: -1, length: 0 })
  })
})

describe('settle', () => {
  it('returns to the top card when the pile changes under the cursor', () => {
    const state = fresh()
    const cursor = cursorOn(state, 'stock')
    draw(state)
    expect(settle(state, cursor)).toEqual(cursorOn(state, 'stock'))
  })

  it('leaves a cursor that is still on a face-up card alone', () => {
    const state = fresh()
    const cursor = cursorOn(state, 't4')
    expect(settle(state, cursor)).toBe(cursor)
  })

  it('moves off a face-down card', () => {
    const state = fresh()
    const cursor = { pile: 't4', index: 1, length: 5 }
    expect(settle(state, cursor).index).toBe(4)
  })
})

describe('firstFaceUp', () => {
  it('is the pile length when nothing is face up', () => {
    expect(firstFaceUp([])).toBe(0)
    const state = fresh()
    expect(firstFaceUp(state.tableau[3])).toBe(3)
  })
})
