/**
 * The win for games that end with their cards in one heap -- Pyramid's discard pile, TriPeaks'
 * waste. Left there, the cascade would throw all 52 from a single spot, low on the board. So
 * once the game is won the cards are drawn sorted into four suit piles across the top, Kings
 * uppermost, the way Klondike's foundations finish, and the cascade runs from those.
 *
 * Only where the cards are drawn changes: the game's state is untouched, so undoing the winning
 * move puts everything straight back.
 */
import { SUITS } from '../engine/deck.js'

/** @typedef {import('../engine/deck.js').Card} Card */
/** @typedef {import('../ui/layout.js').Layout} Layout */

/** Layout keys for the four piles; not piles of the game, only places to draw cards. */
export const GATHER_IDS = SUITS.map((suit) => `gather-${suit}`)

/** Space between the piles, of card width. */
const SPACING = 0.25

/**
 * Adds the four suit piles to a layout: across the top, centred.
 * @param {Layout} layout
 * @param {number} width the board's width
 * @returns {Layout}
 */
export function withGatherPiles(layout, width) {
  const space = layout.cardW * SPACING
  const span = GATHER_IDS.length * layout.cardW + (GATHER_IDS.length - 1) * space
  const left = (width - span) / 2
  const y = layout.cardH * 0.1
  GATHER_IDS.forEach((id, index) => {
    layout.piles[id] = { x: left + index * (layout.cardW + space), y }
  })
  return layout
}

/**
 * Where each card of a pile goes when gathered: onto its suit's pile, relative to the pile it
 * belongs to.
 * @param {Layout} layout
 * @param {string} pileId
 * @param {Card[]} pile
 */
export function gatheredOffsets(layout, pileId, pile) {
  const origin = layout.piles[pileId]
  return pile.map((card) => {
    const at = layout.piles[GATHER_IDS[SUITS.indexOf(card.suit)]]
    return { x: at.x - origin.x, y: at.y - origin.y }
  })
}

/**
 * The cards from the bottom of the stacking order up -- Aces under, Kings on top -- so each
 * pile shows its King.
 * @param {Card[]} cards
 * @returns {string[]}
 */
export function gatheredOrder(cards) {
  return [...cards].sort((a, b) => a.rank - b.rank).map((card) => card.id)
}

/**
 * The cascade's launch order: Kings first, then Queens, taking one from each pile in turn, as
 * Klondike's does.
 * @param {Card[]} cards
 * @returns {Card[]}
 */
export function gatheredCascade(cards) {
  return [...cards].sort((a, b) => b.rank - a.rank || SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit))
}
