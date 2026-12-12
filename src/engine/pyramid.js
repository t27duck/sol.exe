/**
 * Pyramid: 28 cards dealt face up in a pyramid of seven rows, and the aim of clearing it by
 * removing cards in pairs that add up to 13 -- Jack 11, Queen 12, King 13, so a King goes on its
 * own.
 *
 * - A card is free once neither of the two cards overlapping it from the row below remains.
 *   A free card may also pair with a card it alone still overlaps: the two leave together, so
 *   nothing is left resting on a gap.
 * - The stock turns one or three cards at a time onto the waste, whose top card is free to pair
 *   as well.
 * - The waste can be turned back into the stock as many times as the game allows: once, three
 *   times through the deck, or without limit.
 * - Removed cards go to a single discard pile.
 *
 * Scoring: 13 points for every match (a pair, or a King on its own), a point off for every card
 * turned from the stock, and five off for turning the waste back over. The score may go below
 * zero. As with the other games, every change records how to undo itself, points included.
 */
import { KING, createDeck } from './deck.js'
import { createRng, randomGameNumber, shuffle } from './rng.js'

/** @typedef {import('./deck.js').Card} Card */
/** @typedef {'stock'|'waste'|'foundation'|'tableau'} PileKind */

/**
 * @typedef {object} PyramidMove
 * @property {'pair'|'king'|'draw'|'recycle'} kind
 * @property {string} [from] the pile the card was taken from
 * @property {string} [to] the pile of the card it was paired with
 * @property {number} [count] cards turned by a draw, or back by a recycle
 * @property {number} scoreDelta
 * @property {boolean} [won]
 */

/**
 * @typedef {object} PyramidState
 * @property {number} gameNumber
 * @property {boolean} timed
 * @property {1|3} drawCount cards turned from the stock at a time
 * @property {number} maxPasses times through the deck allowed; 0 for no limit
 * @property {number} passes how many times the waste has been turned back into the stock
 * @property {Card[]} stock
 * @property {Card[]} waste
 * @property {Card[]} discard
 * @property {Card[][]} pyramid 28 positions, row by row from the top, each empty or holding one card
 * @property {number} score
 * @property {number} elapsed
 * @property {number} moves
 * @property {PyramidMove[]} history
 * @property {'playing'|'won'} status
 * @property {boolean} started
 */

export const ROWS = 7
export const SIZE = (ROWS * (ROWS + 1)) / 2
export const PYRAMID_IDS = Array.from({ length: SIZE }, (_, index) => `t${index}`)
export const DISCARD_ID = 'f0'
export const MATCH_SCORE = 13
export const DRAW_SCORE = -1 // for each card turned from the stock
export const RECYCLE_SCORE = -5

/** The pass limits on offer; 0 is no limit. */
export const PASS_LIMITS = [1, 3, 0]

/**
 * @param {unknown} value
 * @returns {number} the value if it is a limit Pyramid offers, or no limit
 */
export function passLimit(value) {
  return PASS_LIMITS.includes(/** @type {number} */ (value)) ? /** @type {number} */ (value) : 0
}

/**
 * The pyramid position of row `row`, place `place` (both from 0).
 * @param {number} row
 * @param {number} place
 */
export const positionOf = (row, place) => (row * (row + 1)) / 2 + place

/**
 * @param {number} position
 * @returns {{ row: number, place: number }}
 */
export function rowAndPlace(position) {
  let row = 0
  while (positionOf(row + 1, 0) <= position) row++
  return { row, place: position - positionOf(row, 0) }
}

/**
 * @param {string} pileId
 * @returns {PileKind}
 */
export function pileKind(pileId) {
  if (pileId === 'stock' || pileId === 'waste') return pileId
  if (pileId === DISCARD_ID) return 'foundation'
  if (/^t\d+$/.test(pileId) && Number(pileId.slice(1)) < SIZE) return 'tableau'
  throw new Error(`unknown pile id: ${pileId}`)
}

/**
 * @param {PyramidState} state
 * @param {string} pileId
 * @returns {Card[]}
 */
export function getPile(state, pileId) {
  switch (pileKind(pileId)) {
    case 'stock':
      return state.stock
    case 'waste':
      return state.waste
    case 'foundation':
      return state.discard
    default:
      return state.pyramid[Number(pileId.slice(1))]
  }
}

/** @param {Card[]} pile @returns {Card|undefined} */
const topOf = (pile) => pile[pile.length - 1]

/**
 * @param {{ gameNumber?: number, timed?: boolean, drawCount?: number, maxPasses?: number }} [options]
 * @returns {PyramidState}
 */
export function createPyramid(options = {}) {
  const gameNumber = options.gameNumber ?? randomGameNumber()
  const deck = shuffle(createDeck(), createRng(gameNumber))
  const pyramid = deck.splice(0, SIZE).map((card) => {
    card.faceUp = true
    return [card]
  })

  return {
    gameNumber,
    timed: options.timed ?? false,
    drawCount: options.drawCount === 1 ? 1 : 3,
    maxPasses: passLimit(options.maxPasses),
    passes: 0,
    stock: deck,
    waste: [],
    discard: [],
    pyramid,
    score: 0,
    elapsed: 0,
    moves: 0,
    history: [],
    status: 'playing',
    started: false,
  }
}

/**
 * Whether the card at a pyramid position is uncovered: nothing left at either position that
 * overlaps it from the row below.
 * @param {PyramidState} state
 * @param {number} position
 */
export function isFree(state, position) {
  if (state.pyramid[position].length === 0) return false
  const { row, place } = rowAndPlace(position)
  if (row === ROWS - 1) return true
  return (
    state.pyramid[positionOf(row + 1, place)].length === 0 &&
    state.pyramid[positionOf(row + 1, place + 1)].length === 0
  )
}

/**
 * Whether the only card still overlapping pyramid position `position` is the one at
 * `coverer`: one of the two cards that lay on it has gone, and the other is that one.
 * @param {PyramidState} state
 * @param {number} position
 * @param {number} coverer
 */
export function isCoveredOnlyBy(state, position, coverer) {
  if (state.pyramid[position].length === 0) return false
  const { row, place } = rowAndPlace(position)
  if (row === ROWS - 1) return false
  const left = positionOf(row + 1, place)
  const right = positionOf(row + 1, place + 1)
  if (coverer === left) return state.pyramid[right].length === 0 && state.pyramid[left].length > 0
  if (coverer === right) return state.pyramid[left].length === 0 && state.pyramid[right].length > 0
  return false
}

/**
 * Whether the top card of a pile is free to be removed.
 * @param {PyramidState} state
 * @param {string} fromId
 * @param {number} [count]
 */
export function canTake(state, fromId, count = 1) {
  if (count !== 1) return false
  const kind = pileKind(fromId)
  if (kind === 'waste') return state.waste.length > 0
  if (kind === 'tableau') return isFree(state, Number(fromId.slice(1)))
  return false
}

/**
 * Whether the card on `fromId` may be removed by playing it on `toId`: on a free card it adds
 * up to 13 with, or -- a King -- on the discard pile.
 * @param {PyramidState} state
 * @param {string} fromId
 * @param {string} toId
 * @param {number} [count]
 */
export function canMove(state, fromId, toId, count = 1) {
  if (state.status !== 'playing' || fromId === toId) return false
  if (!canTake(state, fromId, count)) return false

  const card = /** @type {Card} */ (topOf(getPile(state, fromId)))
  if (pileKind(toId) === 'foundation') return card.rank === KING
  // The partner must be free too -- or covered only by the card being played on it.
  const through =
    pileKind(fromId) === 'tableau' &&
    pileKind(toId) === 'tableau' &&
    isCoveredOnlyBy(state, Number(toId.slice(1)), Number(fromId.slice(1)))
  if (!canTake(state, toId) && !through) return false
  const partner = /** @type {Card} */ (topOf(getPile(state, toId)))
  return card.rank + partner.rank === 13
}

/** @param {PyramidState} state */
export function isWon(state) {
  return state.pyramid.every((pile) => pile.length === 0)
}

/**
 * Records a change and settles a win.
 * @param {PyramidState} state
 * @param {PyramidMove} record
 */
function finish(state, record) {
  if (isWon(state)) {
    state.status = 'won'
    record.won = true
    // The game is over with cards still in the stock; show them, as everything is put away.
    for (const card of state.stock) card.faceUp = true
  }
  state.moves++
  state.started = true
  state.history.push(record)
}

/**
 * Removes a pair, or a King on its own.
 * @param {PyramidState} state
 * @param {string} fromId
 * @param {string} toId the partner's pile, or the discard pile for a King
 * @param {number} [count]
 * @returns {boolean} whether it was legal and done
 */
export function move(state, fromId, toId, count = 1) {
  if (!canMove(state, fromId, toId, count)) return false

  const king = pileKind(toId) === 'foundation'
  state.discard.push(/** @type {Card} */ (getPile(state, fromId).pop()))
  if (!king) state.discard.push(/** @type {Card} */ (getPile(state, toId).pop()))

  state.score += MATCH_SCORE
  /** @type {PyramidMove} */
  const record = king
    ? { kind: 'king', from: fromId, scoreDelta: MATCH_SCORE }
    : { kind: 'pair', from: fromId, to: toId, scoreDelta: MATCH_SCORE }
  finish(state, record)
  return true
}

/**
 * The tap shortcut: a free King goes straight to the discard pile.
 * @param {PyramidState} state
 * @param {string} fromId
 */
export function removeKing(state, fromId) {
  return move(state, fromId, DISCARD_ID)
}

/** @param {PyramidState} state */
export function canRecycle(state) {
  if (state.status !== 'playing' || state.stock.length > 0 || state.waste.length === 0) return false
  // The first trip through the deck is the deal itself, so a limit of N allows N - 1 recycles.
  return state.maxPasses === 0 || state.passes < state.maxPasses - 1
}

/**
 * Turns cards from the stock, or the waste back over once the stock is spent.
 * @param {PyramidState} state
 * @returns {boolean} whether anything happened
 */
export function draw(state) {
  if (state.status !== 'playing') return false

  if (state.stock.length > 0) {
    const count = Math.min(state.drawCount, state.stock.length)
    for (let i = 0; i < count; i++) {
      const card = /** @type {Card} */ (state.stock.pop())
      card.faceUp = true
      state.waste.push(card)
    }
    const scoreDelta = count * DRAW_SCORE
    state.score += scoreDelta
    finish(state, { kind: 'draw', count, scoreDelta })
    return true
  }

  if (!canRecycle(state)) return false
  const count = state.waste.length
  while (state.waste.length > 0) {
    const card = /** @type {Card} */ (state.waste.pop())
    card.faceUp = false
    state.stock.push(card)
  }
  state.passes++
  state.score += RECYCLE_SCORE
  finish(state, { kind: 'recycle', count, scoreDelta: RECYCLE_SCORE })
  return true
}

/**
 * Reverses the last change, score included.
 * @param {PyramidState} state
 */
export function undo(state) {
  const record = state.history.pop()
  if (!record) return false

  switch (record.kind) {
    case 'draw':
      for (let i = 0; i < (record.count ?? 1); i++) {
        const card = /** @type {Card} */ (state.waste.pop())
        card.faceUp = false
        state.stock.push(card)
      }
      break
    case 'recycle':
      for (let i = 0; i < /** @type {number} */ (record.count); i++) {
        const card = /** @type {Card} */ (state.stock.pop())
        card.faceUp = true
        state.waste.push(card)
      }
      state.passes--
      break
    case 'pair':
      // The partner went to the discard pile last, so it comes back first.
      getPile(state, /** @type {string} */ (record.to)).push(/** @type {Card} */ (state.discard.pop()))
      getPile(state, /** @type {string} */ (record.from)).push(/** @type {Card} */ (state.discard.pop()))
      break
    default:
      getPile(state, /** @type {string} */ (record.from)).push(/** @type {Card} */ (state.discard.pop()))
  }

  state.score -= record.scoreDelta
  if (record.won) {
    state.status = 'playing'
    for (const card of state.stock) card.faceUp = false
  }
  return true
}

/**
 * True once the stock is spent for good and no free card can be removed.
 * @param {PyramidState} state
 */
export function isStuck(state) {
  if (state.status !== 'playing') return false
  if (state.stock.length > 0 || canRecycle(state)) return false

  const free = ['waste', ...PYRAMID_IDS].filter((id) => canTake(state, id))
  for (const from of free) {
    if (canMove(state, from, DISCARD_ID)) return false
    // Any target, not just free ones: a card may pair with the one it alone covers.
    for (const to of ['waste', ...PYRAMID_IDS]) {
      if (canMove(state, from, to)) return false
    }
  }
  return true
}

/** @param {PyramidState} state @param {number} seconds */
export function setElapsed(state, seconds) {
  state.elapsed = seconds
}

/**
 * Debug shortcut: sweeps every card onto the discard pile and declares the game won, leaving it
 * unstarted so it never reaches the statistics.
 * @param {PyramidState} state
 */
export function forceWin(state) {
  const cards = [...state.stock, ...state.waste, ...state.discard, ...state.pyramid.flat()]
  for (const card of cards) card.faceUp = true
  state.discard = cards
  state.stock = []
  state.waste = []
  state.pyramid = PYRAMID_IDS.map(() => [])
  state.score = 0
  state.passes = 0
  state.elapsed = 0
  state.moves = 0
  state.history = []
  state.started = false
  state.status = 'won'
}
