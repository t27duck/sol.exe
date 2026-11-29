/**
 * Where the keyboard cursor sits, and where each arrow key sends it.
 *
 * Pure geometry over the game state, kept apart from the DOM so the moves can be tested on
 * their own. The board is two rows: stock, waste and the foundations along the top, the seven
 * columns underneath, lined up the way the layout draws them.
 */
import { FOUNDATION_IDS, TABLEAU_IDS, getPile, pileKind } from '../engine/game.js'

/** @typedef {import('../engine/game.js').GameState} GameState */
/** @typedef {import('../engine/deck.js').Card} Card */

/**
 * The card under the cursor is `index`; -1 means an empty pile. `length` is how long the pile
 * was when the cursor landed on it, so a pile that grows or shrinks underneath the cursor sends
 * it back to the top card instead of leaving it on some card in the middle.
 * @typedef {{ pile: string, index: number, length: number }} Cursor
 * @typedef {'left'|'right'|'up'|'down'} Direction
 */

export const TOP_ROW = ['stock', 'waste', ...FOUNDATION_IDS]

/** Which tableau column each top-row pile sits above. Column 2 has nothing over it. */
const COLUMN_OF = { stock: 0, waste: 1, f0: 3, f1: 4, f2: 5, f3: 6 }

/**
 * The first face-up card in a pile, or its length if none is.
 * @param {Card[]} pile
 */
export function firstFaceUp(pile) {
  const index = pile.findIndex((card) => card.faceUp)
  return index === -1 ? pile.length : index
}

/**
 * The cursor on a pile's top card.
 * @param {GameState} state
 * @param {string} pileId
 * @returns {Cursor}
 */
export function cursorOn(state, pileId) {
  const length = getPile(state, pileId).length
  return { pile: pileId, index: length - 1, length }
}

/**
 * Puts a cursor back on a card it may stand on, after the game has changed under it.
 * @param {GameState} state
 * @param {Cursor} cursor
 * @returns {Cursor}
 */
export function settle(state, cursor) {
  const pile = getPile(state, cursor.pile)
  if (pile.length !== cursor.length) return cursorOn(state, cursor.pile)
  if (pileKind(cursor.pile) !== 'tableau') return cursorOn(state, cursor.pile)
  if (cursor.index < firstFaceUp(pile) || cursor.index >= pile.length) {
    return cursorOn(state, cursor.pile)
  }
  return cursor
}

/**
 * @param {GameState} state
 * @param {Cursor} cursor
 * @param {Direction} direction
 * @returns {Cursor}
 */
export function moveCursor(state, cursor, direction) {
  const onTop = TOP_ROW.includes(cursor.pile)
  const pile = getPile(state, cursor.pile)

  if (direction === 'left' || direction === 'right') {
    const row = onTop ? TOP_ROW : TABLEAU_IDS
    const step = direction === 'right' ? 1 : -1
    const next = row[(row.indexOf(cursor.pile) + step + row.length) % row.length]
    return cursorOn(state, next)
  }

  if (direction === 'down') {
    if (onTop) return cursorOn(state, TABLEAU_IDS[COLUMN_OF[cursor.pile]])
    // Down a column is towards its top card: a shorter run.
    if (cursor.index < pile.length - 1) return { ...cursor, index: cursor.index + 1 }
    return cursor
  }

  // Up a column reaches deeper into the face-up run first, then climbs to the top row.
  if (onTop) return cursor
  if (cursor.index > firstFaceUp(pile)) return { ...cursor, index: cursor.index - 1 }
  const column = TABLEAU_IDS.indexOf(cursor.pile)
  const above = TOP_ROW.filter((id) => COLUMN_OF[id] <= column).at(-1) ?? 'stock'
  return cursorOn(state, above)
}
