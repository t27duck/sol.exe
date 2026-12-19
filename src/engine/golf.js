/**
 * Golf: seven columns of five cards, all face up, and the aim of clearing every one of them onto
 * a single waste pile.
 *
 * - The last card of any column may be played onto the waste if it is one rank above or below
 *   the waste's top card. Ace and King are the ends of the line, unless the game was dealt with
 *   wrapping on, when they count as neighbours.
 * - The game may be dealt with Kings blocking, when nothing at all plays on a King: once one
 *   reaches the waste, only the stock can cover it. With wrapping on as well, a King may still
 *   go on an Ace, but no Ace on a King.
 * - The stock turns one card onto the waste at a time. One card starts the waste.
 * - The stock may be gone through once, three times or without limit, as chosen when the game was
 *   dealt. A redeal turns the waste back over to make the stock, all but its top card, which
 *   stays to be played on.
 *
 * Scoring is golf's: a game scores the cards left in the columns, so lower is better, and a game
 * that clears them all scores minus one for each card still in the stock. The score is never
 * kept as a running total -- it is read off the board after every change, so undo needs to put
 * back nothing but the cards.
 */
import { ACE, KING, createDeck } from './deck.js'
import { createRng, randomGameNumber, shuffle } from './rng.js'
import { passLimit } from './pyramid.js'

/** @typedef {import('./deck.js').Card} Card */
/** @typedef {'stock'|'waste'|'tableau'} PileKind */

/**
 * @typedef {object} GolfMove
 * @property {'play'|'draw'|'recycle'} kind
 * @property {string} [from] the column played from
 * @property {number} [count] cards a recycle turned back into the stock
 * @property {boolean} [won]
 */

/**
 * @typedef {object} GolfState
 * @property {number} gameNumber
 * @property {boolean} timed
 * @property {boolean} wrap whether King and Ace count as neighbours
 * @property {boolean} kingsBlock whether nothing may be played on a King
 * @property {number} maxPasses times through the stock allowed; 0 is no limit
 * @property {number} passes how many times the waste has been turned back into the stock
 * @property {Card[]} stock
 * @property {Card[]} waste
 * @property {Card[][]} tableau
 * @property {number} score
 * @property {number} elapsed
 * @property {number} moves
 * @property {GolfMove[]} history
 * @property {'playing'|'won'} status
 * @property {boolean} started
 */

export const COLUMNS = 7
export const COLUMN_SIZE = 5
export const TABLEAU_IDS = Array.from({ length: COLUMNS }, (_, index) => `t${index}`)

/**
 * @param {string} pileId
 * @returns {PileKind}
 */
export function pileKind(pileId) {
  if (pileId === 'stock' || pileId === 'waste') return pileId
  if (/^t\d$/.test(pileId) && Number(pileId.slice(1)) < COLUMNS) return 'tableau'
  throw new Error(`unknown pile id: ${pileId}`)
}

/**
 * @param {GolfState} state
 * @param {string} pileId
 * @returns {Card[]}
 */
export function getPile(state, pileId) {
  switch (pileKind(pileId)) {
    case 'stock':
      return state.stock
    case 'waste':
      return state.waste
    default:
      return state.tableau[Number(pileId.slice(1))]
  }
}

/** @param {Card[]} pile @returns {Card|undefined} */
const topOf = (pile) => pile[pile.length - 1]

/**
 * The score as the board stands: the cards left in the columns, or once they are all gone,
 * minus the cards left in the stock.
 * @param {GolfState} state
 */
export function scoreOf(state) {
  const left = state.tableau.reduce((sum, column) => sum + column.length, 0)
  return left > 0 ? left : -state.stock.length
}

/**
 * @param {{ gameNumber?: number, timed?: boolean, wrap?: boolean, kingsBlock?: boolean, maxPasses?: number }} [options]
 * @returns {GolfState}
 */
export function createGolf(options = {}) {
  const gameNumber = options.gameNumber ?? randomGameNumber()
  const deck = shuffle(createDeck(), createRng(gameNumber))
  for (const card of deck) card.faceUp = true
  const tableau = Array.from({ length: COLUMNS }, () => deck.splice(0, COLUMN_SIZE))
  const first = /** @type {Card} */ (deck.pop())
  for (const card of deck) card.faceUp = false

  /** @type {GolfState} */
  const state = {
    gameNumber,
    timed: options.timed ?? false,
    wrap: options.wrap ?? false,
    kingsBlock: options.kingsBlock ?? false,
    maxPasses: passLimit(options.maxPasses ?? 1),
    passes: 0,
    stock: deck,
    waste: [first],
    tableau,
    score: 0,
    elapsed: 0,
    moves: 0,
    history: [],
    status: 'playing',
    started: false,
  }
  state.score = scoreOf(state)
  return state
}

/**
 * Ranks one apart, and with wrapping on, King and Ace as well.
 * @param {number} a
 * @param {number} b
 * @param {boolean} wrap
 */
export function areNeighbours(a, b, wrap) {
  const gap = Math.abs(a - b)
  return gap === 1 || (wrap && gap === KING - ACE)
}

/**
 * Whether a card may be lifted: the last card of a column.
 * @param {GolfState} state
 * @param {string} fromId
 * @param {number} [count]
 */
export function canTake(state, fromId, count = 1) {
  return count === 1 && pileKind(fromId) === 'tableau' && getPile(state, fromId).length > 0
}

/**
 * Whether the last card of `fromId` may be played on the waste.
 * @param {GolfState} state
 * @param {string} fromId
 * @param {string} [toId]
 * @param {number} [count]
 */
export function canMove(state, fromId, toId = 'waste', count = 1) {
  if (state.status !== 'playing' || toId !== 'waste') return false
  if (!canTake(state, fromId, count)) return false
  const card = /** @type {Card} */ (topOf(getPile(state, fromId)))
  const target = topOf(state.waste)
  if (!target) return true
  if (state.kingsBlock && target.rank === KING) return false
  return areNeighbours(card.rank, target.rank, state.wrap)
}

/** @param {GolfState} state */
export function isWon(state) {
  return state.tableau.every((column) => column.length === 0)
}

/**
 * @param {GolfState} state
 * @param {GolfMove} record
 */
function finish(state, record) {
  if (isWon(state)) {
    state.status = 'won'
    record.won = true
    // The game is over with cards still in the stock; show them, as everything is put away.
    for (const card of state.stock) card.faceUp = true
  }
  state.score = scoreOf(state)
  state.moves++
  state.started = true
  state.history.push(record)
}

/**
 * Plays the last card of a column onto the waste.
 * @param {GolfState} state
 * @param {string} fromId
 * @param {string} [toId]
 * @param {number} [count]
 * @returns {boolean} whether it was legal and done
 */
export function move(state, fromId, toId = 'waste', count = 1) {
  if (!canMove(state, fromId, toId, count)) return false
  state.waste.push(/** @type {Card} */ (getPile(state, fromId).pop()))
  finish(state, { kind: 'play', from: fromId })
  return true
}

/**
 * The tap shortcut: a column's last card goes to the waste if it can.
 * @param {GolfState} state
 * @param {string} fromId
 */
export function play(state, fromId) {
  return move(state, fromId, 'waste')
}

/**
 * Whether the empty stock can be made again from the waste.
 * @param {GolfState} state
 */
export function canRecycle(state) {
  if (state.status !== 'playing' || state.stock.length > 0 || state.waste.length < 2) return false
  // The first trip through the stock is the deal itself, so a limit of N allows N - 1 redeals.
  return state.maxPasses === 0 || state.passes < state.maxPasses - 1
}

/**
 * Turns the next card of the stock onto the waste, or with the stock empty, turns the waste
 * back over to make it again, leaving the waste's top card to play on.
 * @param {GolfState} state
 */
export function draw(state) {
  if (state.status !== 'playing') return false
  if (state.stock.length > 0) {
    const card = /** @type {Card} */ (state.stock.pop())
    card.faceUp = true
    state.waste.push(card)
    finish(state, { kind: 'draw' })
    return true
  }
  if (!canRecycle(state)) return false
  const turned = state.waste.splice(0, state.waste.length - 1).reverse()
  for (const card of turned) card.faceUp = false
  state.stock = turned
  state.passes++
  finish(state, { kind: 'recycle', count: turned.length })
  return true
}

/**
 * Why a click on the stock did nothing, for the status bar.
 * @param {GolfState} state
 * @returns {string|null}
 */
export function drawRefusal(state) {
  if (state.status !== 'playing' || state.stock.length > 0) return null
  return state.waste.length < 2 ? null : 'No more passes through the deck.'
}

/**
 * Reverses the last change.
 * @param {GolfState} state
 */
export function undo(state) {
  const record = state.history.pop()
  if (!record) return false

  if (record.won) {
    state.status = 'playing'
    for (const card of state.stock) card.faceUp = false
  }
  if (record.kind === 'recycle') {
    const turned = state.stock.splice(0, state.stock.length).reverse()
    for (const card of turned) card.faceUp = true
    state.waste.unshift(...turned)
    state.passes--
  } else {
    const card = /** @type {Card} */ (state.waste.pop())
    if (record.kind === 'draw') {
      card.faceUp = false
      state.stock.push(card)
    } else {
      getPile(state, /** @type {string} */ (record.from)).push(card)
    }
  }
  state.score = scoreOf(state)
  return true
}

/**
 * True once the stock is spent, cannot be dealt again, and no column's last card goes on the
 * waste.
 * @param {GolfState} state
 */
export function isStuck(state) {
  if (state.status !== 'playing' || state.stock.length > 0 || canRecycle(state)) return false
  return !TABLEAU_IDS.some((id) => canMove(state, id))
}

/** @param {GolfState} state @param {number} seconds */
export function setElapsed(state, seconds) {
  state.elapsed = seconds
}

/**
 * Debug shortcut: every card onto the waste and the game won, left unstarted so it never
 * reaches the statistics.
 * @param {GolfState} state
 */
export function forceWin(state) {
  const cards = [...state.stock, ...state.waste, ...state.tableau.flat()]
  for (const card of cards) card.faceUp = true
  state.waste = cards
  state.stock = []
  state.tableau = TABLEAU_IDS.map(() => [])
  state.score = 0
  state.elapsed = 0
  state.moves = 0
  state.history = []
  state.started = false
  state.status = 'won'
}
