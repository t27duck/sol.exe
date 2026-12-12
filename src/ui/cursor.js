/**
 * Where the keyboard cursor sits, and where each arrow key sends it.
 *
 * Pure geometry over the game state, kept apart from the DOM so the moves can be tested on
 * their own. The board is two rows: stock, waste and the foundations along the top, the seven
 * columns underneath, lined up the way the layout draws them.
 */
import { FOUNDATION_IDS, TABLEAU_IDS, getPile } from '../engine/game.js'

/** Any game's state: the cursor only reads it through `nav.getPile`. @typedef {any} GameState */
/** @typedef {import('../engine/deck.js').Card} Card */

/**
 * The card under the cursor is `index`; -1 means an empty pile. `length` is how long the pile
 * was when the cursor landed on it, so a pile that grows or shrinks underneath the cursor sends
 * it back to the top card instead of leaving it on some card in the middle.
 * @typedef {{ pile: string, index: number, length: number }} Cursor
 * @typedef {'left'|'right'|'up'|'down'} Direction
 */

export const TOP_ROW = ['stock', 'waste', ...FOUNDATION_IDS]

/**
 * The board as the cursor sees it: the piles along the top, the columns underneath, and which
 * column each top-row pile sits over.
 * @typedef {object} Navigation
 * @property {(state: any, pileId: string) => Card[]} getPile
 * @property {string[]} topRow
 * @property {string[]} columns
 * @property {Record<string, number>} columnOf
 * @property {boolean} [rowBelow] the row is under the columns rather than over them
 * @property {string[][]} [grid] for a board that is not columns at all -- a pyramid -- the
 *   piles as rows of single cards, top to bottom. Left and right walk a row, up and down step
 *   to the nearest pile in the next row. The column fields are then unused.
 * @property {Record<string, number>} [across] for a grid whose rows are not simply centred on
 *   each other, each pile's position across the board; up and down then go to the pile nearest
 *   it in the next row
 * @property {string} [start] where the cursor first appears; the first column by default
 */

/** @param {Navigation} nav @returns {string} the pile the cursor starts on */
export const startPile = (nav) => nav.start ?? nav.grid?.[0][0] ?? nav.columns[0]

/**
 * Arrow keys over a grid of piles. Rows are centred on each other, as a pyramid's are, so
 * stepping up or down keeps to the pile nearest above or below.
 * @param {any} state
 * @param {Cursor} cursor
 * @param {Direction} direction
 * @param {Navigation} nav
 * @param {string[][]} grid
 */
function moveOnGrid(state, cursor, direction, nav, grid) {
  const row = grid.findIndex((piles) => piles.includes(cursor.pile))
  if (row === -1) return cursorOn(state, startPile(nav), nav)
  const place = grid[row].indexOf(cursor.pile)

  if (direction === 'left' || direction === 'right') {
    const piles = grid[row]
    const step = direction === 'right' ? 1 : -1
    return cursorOn(state, piles[(place + step + piles.length) % piles.length], nav)
  }

  const next = grid[row + (direction === 'down' ? 1 : -1)]
  if (!next) return cursor
  const across = nav.across
  if (across) {
    const here = across[cursor.pile]
    const closest = next.reduce((best, id) =>
      Math.abs(across[id] - here) < Math.abs(across[best] - here) ? id : best,
    )
    return cursorOn(state, closest, nav)
  }
  const nearest = Math.round(place + (next.length - grid[row].length) / 2)
  return cursorOn(state, next[Math.max(0, Math.min(next.length - 1, nearest))], nav)
}

/**
 * Klondike's board. Column 2 has nothing over it.
 * @type {Navigation}
 */
export const KLONDIKE_NAVIGATION = {
  getPile,
  topRow: TOP_ROW,
  columns: TABLEAU_IDS,
  columnOf: { stock: 0, waste: 1, f0: 3, f1: 4, f2: 5, f3: 6 },
}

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
 * @param {Navigation} [nav]
 * @returns {Cursor}
 */
export function cursorOn(state, pileId, nav = KLONDIKE_NAVIGATION) {
  const length = nav.getPile(state, pileId).length
  return { pile: pileId, index: length - 1, length }
}

/**
 * Puts a cursor back on a card it may stand on, after the game has changed under it.
 * @param {GameState} state
 * @param {Cursor} cursor
 * @param {Navigation} [nav]
 * @returns {Cursor}
 */
export function settle(state, cursor, nav = KLONDIKE_NAVIGATION) {
  // On a grid every pile shows only its top card, so the cursor is always on that.
  if (nav.grid) {
    const known = nav.grid.some((piles) => piles.includes(cursor.pile))
    return cursorOn(state, known ? cursor.pile : startPile(nav), nav)
  }
  // A pile the board no longer has -- the game changed under the cursor -- starts it over.
  if (!nav.topRow.includes(cursor.pile) && !nav.columns.includes(cursor.pile)) {
    return cursorOn(state, nav.columns[0], nav)
  }
  const pile = nav.getPile(state, cursor.pile)
  if (pile.length !== cursor.length) return cursorOn(state, cursor.pile, nav)
  if (!nav.columns.includes(cursor.pile)) return cursorOn(state, cursor.pile, nav)
  if (cursor.index < firstFaceUp(pile) || cursor.index >= pile.length) {
    return cursorOn(state, cursor.pile, nav)
  }
  return cursor
}

/**
 * @param {GameState} state
 * @param {Cursor} cursor
 * @param {Direction} direction
 * @param {Navigation} [nav]
 * @returns {Cursor}
 */
export function moveCursor(state, cursor, direction, nav = KLONDIKE_NAVIGATION) {
  if (nav.grid) return moveOnGrid(state, cursor, direction, nav, nav.grid)
  const onTop = nav.topRow.includes(cursor.pile)
  const pile = nav.getPile(state, cursor.pile)

  if (direction === 'left' || direction === 'right') {
    const row = onTop ? nav.topRow : nav.columns
    const step = direction === 'right' ? 1 : -1
    const next = row[(row.indexOf(cursor.pile) + step + row.length) % row.length]
    return cursorOn(state, next, nav)
  }

  const below = Boolean(nav.rowBelow)
  /** The row pile over (or under) the cursor's column, or the nearest one to its left. */
  const rowPile = () => {
    const column = nav.columns.indexOf(cursor.pile)
    return nav.topRow.filter((id) => nav.columnOf[id] <= column).at(-1) ?? nav.topRow[0]
  }

  if (direction === 'down') {
    if (onTop) return below ? cursor : cursorOn(state, nav.columns[nav.columnOf[cursor.pile]], nav)
    // Down a column is towards its top card: a shorter run. Past it is the row, if it is below.
    if (cursor.index < pile.length - 1) return { ...cursor, index: cursor.index + 1 }
    return below ? cursorOn(state, rowPile(), nav) : cursor
  }

  // Up a column reaches deeper into the face-up run first, then climbs to the row, if it is above.
  if (onTop) return below ? cursorOn(state, nav.columns[nav.columnOf[cursor.pile]], nav) : cursor
  if (cursor.index > firstFaceUp(pile)) return { ...cursor, index: cursor.index - 1 }
  return below ? cursor : cursorOn(state, rowPile(), nav)
}
