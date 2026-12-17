/**
 * Board geometry.
 *
 * Everything is expressed as a multiple of the card width, and the card width is whatever makes
 * the whole board -- top row plus a full-length tableau column -- fit the space available. That
 * single rule is what makes the same layout work on a desktop, a phone held upright, and the
 * same phone turned on its side, with no breakpoints and no scrolling.
 *
 * The size is a function of the viewport only, and so is the fan: nothing on the board moves
 * because of the cards. The cards are sized for the longest column a game can produce, so the
 * fan never has to close up as a column grows. Where a game has no such limit, a column that
 * outgrows its room tightens its own fan, and every other column stays as it was.
 */

import { FOUNDATION_IDS, TABLEAU_IDS } from '../engine/game.js'

/** Windows dealt 71x96 cards, and the art was rebuilt at that ratio. */
export const CARD_RATIO = 96 / 71

/** All as fractions of the card width, except where noted. */
const GAP_X = 0.12 // the tightest the columns are ever packed
const GAP_X_MAX = 0.5 // how far they may spread when the board is wider than it needs
const PAD_Y = 0.1 // of card height
const ROW_GAP = 0.22 // of card height, between the top row and the tableau
const FAN_UP_MAX = 0.5 // of card height
const FAN_UP_MIN = 0.12 // the fan a reserve-length column is guaranteed room for
const FAN_UP_FLOOR = 0.08 // and the tightest a column past the reserve may squeeze itself
const FAN_DOWN_SHARE = 0.42 // a face-down card takes this share of a face-up card's step
const WASTE_FAN = 0.3

/** Beyond this the cards stop growing and the board simply centres itself. */
const MAX_CARD_W = 170
const MIN_CARD_W = 26

/**
 * The vertical steps a column of `down` face-down and `up` face-up cards needs, counted in
 * face-up steps so the two can be solved for together.
 * @param {number} down
 * @param {number} up
 */
const stepsIn = (down, up) => down * FAN_DOWN_SHARE + Math.max(0, up - 1)

/**
 * Cards are sized, and the fan spaced, for a column of this many steps -- always, whatever is
 * on the board. Sizing against the tallest column as it stands would mean every card on the
 * board moved the moment one column outgrew it, and moved back when it was cleared.
 *
 * Klondike's columns have a hard limit: the most any column is dealt face down is six, and the
 * most it can hold face up is a King-to-Ace run. Reserving room for exactly that means no deal
 * can ever make the fan close up. It costs about a tenth of the card size on a board short
 * enough for its height to be the binding constraint (a wide desktop window); phones are limited
 * by their width instead, and pay nothing for it.
 */
const RESERVE_STEPS = stepsIn(6, 13)

/**
 * Where a pile in the row sits: over a column, optionally nudged sideways by a share of a card
 * width, so piles can overlap the way Spider's finished suits do.
 * @typedef {number | { column: number, shift: number }} RowSlot
 */

/**
 * The shape of a board: how many columns it has, which piles share the row with them and where,
 * and how long a column the cards are sized for.
 * @typedef {object} LayoutSpec
 * @property {number} columns
 * @property {string[]} tableauIds the columns, left to right
 * @property {Record<string, RowSlot>} topRow pile id to where it sits in the row
 * @property {boolean} [rowBelow] put the row along the bottom of the board, under the columns
 * @property {number} [panel] width, in cards, of a panel centred in the row (Spider's score box)
 * @property {number} reserveSteps how long a column the cards are sized and the fan spaced
 *   for; see {@link RESERVE_STEPS}. A column longer than this tightens its own fan to fit.
 */

/** @type {LayoutSpec} */
export const KLONDIKE_LAYOUT = {
  columns: 7,
  tableauIds: TABLEAU_IDS,
  // Foundations occupy the right-hand four columns; column 2 is the gap Windows left.
  topRow: { stock: 0, waste: 1, ...Object.fromEntries(FOUNDATION_IDS.map((id, index) => [id, index + 3])) },
  reserveSteps: RESERVE_STEPS,
}

/**
 * @typedef {object} Layout
 * @property {number} cardW
 * @property {number} cardH
 * @property {number} gapX
 * @property {number} fanUp vertical step between face-up tableau cards
 * @property {number} fanDown vertical step between face-down tableau cards
 * @property {Record<string, number>} [columnFans] the face-up step of any column too long for
 *   {@link fanUp}, by pile id; its face-down step shrinks in proportion
 * @property {number} wasteFan horizontal step between fanned waste cards
 * @property {Record<string, { x: number, y: number }>} piles top-left of every pile
 * @property {{ x: number, y: number, width: number, height: number }} [panel]
 */

/**
 * @param {number} width available board width in CSS pixels
 * @param {number} height available board height
 * @param {{ down: number, up: number }[]} columns how each tableau column is currently stacked
 * @param {LayoutSpec} [spec] the board's shape; Klondike's unless a game says otherwise
 * @returns {Layout}
 */
export function computeLayout(width, height, columns, spec = KLONDIKE_LAYOUT) {
  const count = spec.columns
  const reserve = spec.reserveSteps

  // The columns, the gaps between them, and half a gap of margin at each edge.
  const byWidth = width / (count + (count + 1) * GAP_X)

  // Top row + row gap + a reserve-length column at its tightest fan, plus padding above and
  // below. Note what is absent: the columns. The card size answers to the viewport alone.
  const byHeight = height / (CARD_RATIO * (2 + 2 * PAD_Y + ROW_GAP + reserve * FAN_UP_MIN))

  const cardW = Math.max(MIN_CARD_W, Math.min(byWidth, byHeight, MAX_CARD_W))
  const cardH = cardW * CARD_RATIO

  // A board wider than the columns need lets them spread out rather than huddle in the middle.
  const gapX = Math.min(
    cardW * GAP_X_MAX,
    Math.max(cardW * GAP_X, (width - count * cardW) / (count + 1)),
  )

  const columnsWidth = count * cardW + (count - 1) * gapX
  const originX = Math.max(gapX / 2, (width - columnsWidth) / 2)

  // The tableau sits a fixed distance under the top row, whatever the board's height. A tall
  // phone has more height than seven columns of width-limited cards can use, and the spare is
  // left below the columns -- where a long column grows into it -- rather than opened up as a
  // gulf between the deck and the tableau.
  const rowGap = cardH * ROW_GAP

  const originY = cardH * PAD_Y
  // With the row underneath, the columns take the top and the row is pinned to the bottom edge,
  // so a tall board opens its spare room up between the two, where the columns grow into it.
  const tableauY = spec.rowBelow ? originY : originY + cardH + rowGap
  const rowY = spec.rowBelow ? Math.max(tableauY + cardH + rowGap, height - cardH - originY) : originY

  // What is left under the tableau's first card, shared out between a reserve-length column's
  // steps. Every column fans at that step however long it gets, up to the reserve.
  const forFan = height - cardH * (2 + 2 * PAD_Y) - rowGap
  const fanUp = Math.min(cardH * FAN_UP_MAX, Math.max(cardH * FAN_UP_FLOOR, forFan / reserve))

  // A column past the reserve -- only possible where a game has no hard limit, as Spider does
  // not -- shares the same room out between its own cards. The rest of the board is untouched.
  /** @type {Record<string, number>} */
  const columnFans = {}
  columns.forEach(({ down, up }, index) => {
    const steps = stepsIn(down, up)
    if (steps > reserve) {
      columnFans[spec.tableauIds[index]] = Math.min(fanUp, Math.max(cardH * FAN_UP_FLOOR, forFan / steps))
    }
  })

  /** @param {number} column */
  const x = (column) => originX + column * (cardW + gapX)

  /** @type {Record<string, { x: number, y: number }>} */
  const piles = {}
  for (const [id, slot] of Object.entries(spec.topRow)) {
    const at = typeof slot === 'number' ? x(slot) : x(slot.column) + slot.shift * cardW
    piles[id] = { x: at, y: rowY }
  }
  spec.tableauIds.forEach((id, index) => {
    piles[id] = { x: x(index), y: tableauY }
  })

  const panelWidth = (spec.panel ?? 0) * cardW
  const panel = spec.panel
    ? { x: originX + (columnsWidth - panelWidth) / 2, y: rowY, width: panelWidth, height: cardH }
    : undefined

  return {
    cardW,
    cardH,
    gapX,
    fanUp,
    fanDown: fanUp * FAN_DOWN_SHARE,
    columnFans,
    wasteFan: cardW * WASTE_FAN,
    piles,
    panel,
  }
}

/**
 * Summarises the tableau for {@link computeLayout}, which only needs the shape of each column.
 * A game with no columns has nothing to summarise.
 * @param {{ tableau?: import('../engine/deck.js').Card[][] }} state
 */
export function columnProfile(state) {
  return (state.tableau ?? []).map((column) => ({
    down: column.filter((card) => !card.faceUp).length,
    up: column.filter((card) => card.faceUp).length,
  }))
}

/**
 * Where each card in a pile sits, relative to the pile's own top-left corner.
 *
 * Only the tableau fans vertically and only the waste fans sideways; stock and foundations show
 * their top card and hide the rest underneath it.
 * @param {Layout} layout
 * @param {string} pileId
 * @param {import('../engine/deck.js').Card[]} pile
 * @param {1|3} drawCount
 * @returns {{ x: number, y: number }[]}
 */
export function cardOffsets(layout, pileId, pile, drawCount) {
  if (pileId[0] === 't') {
    const tightened = layout.columnFans?.[pileId]
    const fanUp = tightened ?? layout.fanUp
    const fanDown = tightened === undefined ? layout.fanDown : tightened * FAN_DOWN_SHARE
    let y = 0
    return pile.map((card, index) => {
      const at = { x: 0, y }
      // The step belongs to the card being covered, not the one on top of it.
      if (index < pile.length - 1) y += card.faceUp ? fanUp : fanDown
      return at
    })
  }

  if (pileId === 'waste') {
    // Draw-three shows the last three turned cards side by side, the way the original did.
    const fanned = drawCount === 3 ? Math.min(3, pile.length) : 1
    const first = pile.length - fanned
    return pile.map((_, index) => ({
      x: index < first ? 0 : (index - first) * layout.wasteFan,
      y: 0,
    }))
  }

  return pile.map(() => ({ x: 0, y: 0 }))
}
