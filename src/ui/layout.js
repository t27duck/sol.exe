/**
 * Board geometry.
 *
 * Everything is expressed as a multiple of the card width, and the card width is whatever makes
 * the whole board -- top row plus a full-length tableau column -- fit the space available. That
 * single rule is what makes the same layout work on a desktop, a phone held upright, and the
 * same phone turned on its side, with no breakpoints and no scrolling.
 *
 * The size is a function of the viewport only. Cards never resize because of the cards: a column
 * that runs long tightens its own fan, and everything else on the board stays where it was.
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
const FAN_UP_FLOOR = 0.08 // and the tightest a longer column may squeeze itself
const FAN_DOWN_SHARE = 0.42 // a face-down card takes this share of a face-up card's step
const WASTE_FAN = 0.3

/** Beyond this the cards stop growing and the board simply centres itself. */
const MAX_CARD_W = 170
const MIN_CARD_W = 26

/**
 * Cards are sized for a column of this many steps -- always, whatever is on the board. Sizing
 * against the tallest column as it stands would mean every card on the board resized the moment
 * one column outgrew it, and resized back when it was cleared. So the reserve is a constant, and
 * a column that outgrows it tightens its own fan instead. Only the viewport moves the cards.
 *
 * Which makes the number matter: past the reserve, every extra card comes out of the fan, and a
 * covered card has to show enough of itself to be read. Two measurements set it. Playing four
 * hundred deals out, the deepest column of a game runs to ten steps in the median game and
 * eleven and a half at the ninetieth percentile; and a covered card needs about a tenth of its
 * height showing before the corner index is cut into illegibility. Eleven keeps all but the
 * rarest games above that line, and costs about an eighth of the card size on a board that is
 * short enough to be the binding constraint (a wide desktop window; phones are limited by their
 * width instead, and pay nothing for it).
 */
const RESERVE_STEPS = 11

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
 * @property {number} reserveSteps see {@link RESERVE_STEPS}
 * @property {number} [fanSteps] how long a column the fan is spaced for, when that should be
 *   shorter than the reserve: the columns open out while they are short and close up as they
 *   grow, rather than holding the reserve's tight fan from the start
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
 * @property {number} wasteFan horizontal step between fanned waste cards
 * @property {Record<string, { x: number, y: number }>} piles top-left of every pile
 * @property {{ x: number, y: number, width: number, height: number }} [panel]
 */

/**
 * The vertical steps a column of `down` face-down and `up` face-up cards needs, counted in
 * face-up steps so the two can be solved for together.
 * @param {number} down
 * @param {number} up
 */
const stepsIn = (down, up) => down * FAN_DOWN_SHARE + Math.max(0, up - 1)

/**
 * @param {number} width available board width in CSS pixels
 * @param {number} height available board height
 * @param {{ down: number, up: number }[]} columns how each tableau column is currently stacked
 * @param {LayoutSpec} [spec] the board's shape; Klondike's unless a game says otherwise
 * @returns {Layout}
 */
export function computeLayout(width, height, columns, spec = KLONDIKE_LAYOUT) {
  const steps = columns.reduce((most, { down, up }) => Math.max(most, stepsIn(down, up)), 0)
  const count = spec.columns
  const reserve = spec.reserveSteps

  // The columns, the gaps between them, and half a gap of margin at each edge.
  const byWidth = width / (count + (count + 1) * GAP_X)

  // Top row + row gap + a reserve-length column at its tightest fan, plus padding above and
  // below. Note what is absent: `steps`. The card size answers to the viewport and nothing else.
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

  // What is left under the tableau's first card. A column inside the reserve fans at the reserve
  // step; a longer one shares the same room out between more cards, and only the fan changes.
  const forFan = height - cardH * (2 + 2 * PAD_Y) - rowGap
  const fanUp = Math.min(
    cardH * FAN_UP_MAX,
    Math.max(cardH * FAN_UP_FLOOR, forFan / Math.max(steps, spec.fanSteps ?? reserve)),
  )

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
    let y = 0
    return pile.map((card, index) => {
      const at = { x: 0, y }
      // The step belongs to the card being covered, not the one on top of it.
      if (index < pile.length - 1) y += card.faceUp ? layout.fanUp : layout.fanDown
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
