/**
 * TriPeaks: 28 cards dealt as three overlapping peaks, and the aim of clearing all three onto a
 * single waste pile.
 *
 * - The peaks are four rows: the three peak cards, six, nine, and a base of ten. Only the base
 *   is dealt face up; a card turns up once both cards overlapping it have gone.
 * - Any uncovered card one rank above or below the waste's top card may be played onto it, and
 *   King and Ace count as neighbours, so a run can wrap round.
 * - The stock turns one card onto the waste at a time, once through. One card starts the waste.
 *
 * Scoring is Windows': each card played in a run scores one more than the last (1, 2, 3...);
 * turning a card from the stock costs 5 and starts the run again. Clearing the first two peaks
 * pays 15 each, and the third 30. A game that ends with cards still on the peaks loses 5 for
 * each of them -- see {@link finalScore}. The score may go below zero. Every change records how
 * to undo itself, points and run included.
 */
import { ACE, KING, createDeck } from './deck.js'
import { createRng, randomGameNumber, shuffle } from './rng.js'

/** @typedef {import('./deck.js').Card} Card */
/** @typedef {'stock'|'waste'|'tableau'} PileKind */

/**
 * @typedef {object} TriPeaksMove
 * @property {'play'|'draw'} kind
 * @property {string} [from] the peaks position played from
 * @property {number[]} [flipped] positions the play turned face up
 * @property {number} run the run before the change, so undo can restore it
 * @property {number} scoreDelta
 * @property {boolean} [won]
 */

/**
 * @typedef {object} TriPeaksState
 * @property {number} gameNumber
 * @property {boolean} timed
 * @property {Card[]} stock
 * @property {Card[]} waste
 * @property {Card[][]} peaks 28 positions, row by row from the peak cards down, each empty or
 *   holding one card
 * @property {number} run cards played since the stock was last turned
 * @property {number} score
 * @property {number} elapsed
 * @property {number} moves
 * @property {TriPeaksMove[]} history
 * @property {'playing'|'won'} status
 * @property {boolean} started
 */

/** Cards in each row, from the peaks down. */
export const ROW_SIZES = [3, 6, 9, 10]
export const ROW_STARTS = [0, 3, 9, 18]
export const SIZE = 28
export const PEAK_IDS = Array.from({ length: SIZE }, (_, index) => `t${index}`)

export const PEAK_BONUS = 15
export const LAST_PEAK_BONUS = 30
export const DRAW_SCORE = -5
export const LEFT_OVER_SCORE = -5 // for each card still on the peaks when a game ends unfinished

/**
 * @param {number} position
 * @returns {{ row: number, place: number }}
 */
export function rowAndPlace(position) {
  const row = ROW_STARTS.filter((start) => start <= position).length - 1
  return { row, place: position - ROW_STARTS[row] }
}

/**
 * The two positions overlapping each position from the row below; none for the base.
 * Each peak's second row splits into pairs, and each pair sits on three cards of the row below
 * it, which is what joins the three peaks at their feet.
 * @type {number[][]}
 */
export const COVERED_BY = Array.from({ length: SIZE }, (_, position) => {
  const { row, place } = rowAndPlace(position)
  let below
  if (row === 0) below = 2 * place
  else if (row === 1) below = place + Math.floor(place / 2)
  else if (row === 2) below = place
  else return []
  return [ROW_STARTS[row + 1] + below, ROW_STARTS[row + 1] + below + 1]
})

/**
 * Where each position sits across the board, in card steps from the base's left-hand card, so
 * the layout and the keyboard agree on what lies above what.
 * @type {number[]}
 */
export const ACROSS = Array.from({ length: SIZE }, (_, position) => {
  const { row, place } = rowAndPlace(position)
  if (row === 3) return place
  if (row === 2) return place + 0.5
  if (row === 1) return place + Math.floor(place / 2) + 1
  return 3 * place + 1.5
})

/**
 * @param {string} pileId
 * @returns {PileKind}
 */
export function pileKind(pileId) {
  if (pileId === 'stock' || pileId === 'waste') return pileId
  if (/^t\d+$/.test(pileId) && Number(pileId.slice(1)) < SIZE) return 'tableau'
  throw new Error(`unknown pile id: ${pileId}`)
}

/**
 * @param {TriPeaksState} state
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
      return state.peaks[Number(pileId.slice(1))]
  }
}

/** @param {Card[]} pile @returns {Card|undefined} */
const topOf = (pile) => pile[pile.length - 1]

/**
 * @param {{ gameNumber?: number, timed?: boolean }} [options]
 * @returns {TriPeaksState}
 */
export function createTriPeaks(options = {}) {
  const gameNumber = options.gameNumber ?? randomGameNumber()
  const deck = shuffle(createDeck(), createRng(gameNumber))
  const peaks = deck.splice(0, SIZE).map((card, position) => {
    card.faceUp = position >= ROW_STARTS[3]
    return [card]
  })
  const first = /** @type {Card} */ (deck.pop())
  first.faceUp = true

  return {
    gameNumber,
    timed: options.timed ?? false,
    stock: deck,
    waste: [first],
    peaks,
    run: 0,
    score: 0,
    elapsed: 0,
    moves: 0,
    history: [],
    status: 'playing',
    started: false,
  }
}

/**
 * Whether the card at a position has nothing left overlapping it.
 * @param {TriPeaksState} state
 * @param {number} position
 */
export function isUncovered(state, position) {
  return COVERED_BY[position].every((over) => state.peaks[over].length === 0)
}

/**
 * Ranks one apart, with King and Ace next to each other.
 * @param {number} a
 * @param {number} b
 */
export function areNeighbours(a, b) {
  const gap = Math.abs(a - b)
  return gap === 1 || gap === KING - ACE
}

/**
 * Whether a card may be lifted: an uncovered card in the peaks.
 * @param {TriPeaksState} state
 * @param {string} fromId
 * @param {number} [count]
 */
export function canTake(state, fromId, count = 1) {
  if (count !== 1 || pileKind(fromId) !== 'tableau') return false
  const position = Number(fromId.slice(1))
  const card = topOf(state.peaks[position])
  return Boolean(card?.faceUp) && isUncovered(state, position)
}

/**
 * Whether the card at `fromId` may be played on the waste.
 * @param {TriPeaksState} state
 * @param {string} fromId
 * @param {string} [toId]
 * @param {number} [count]
 */
export function canMove(state, fromId, toId = 'waste', count = 1) {
  if (state.status !== 'playing' || toId !== 'waste') return false
  if (!canTake(state, fromId, count)) return false
  const card = /** @type {Card} */ (topOf(getPile(state, fromId)))
  const target = topOf(state.waste)
  return !target || areNeighbours(card.rank, target.rank)
}

/** @param {TriPeaksState} state */
export function isWon(state) {
  return state.peaks.every((pile) => pile.length === 0)
}

/**
 * @param {TriPeaksState} state
 * @param {TriPeaksMove} record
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
 * Plays an uncovered card onto the waste, turning up whatever it uncovers.
 * @param {TriPeaksState} state
 * @param {string} fromId
 * @param {string} [toId]
 * @param {number} [count]
 * @returns {boolean} whether it was legal and done
 */
export function move(state, fromId, toId = 'waste', count = 1) {
  if (!canMove(state, fromId, toId, count)) return false

  const position = Number(fromId.slice(1))
  const card = /** @type {Card} */ (state.peaks[position].pop())
  state.waste.push(card)

  /** @type {number[]} */
  const flipped = []
  COVERED_BY.forEach((over, below) => {
    const waiting = topOf(state.peaks[below])
    if (over.includes(position) && waiting && !waiting.faceUp && isUncovered(state, below)) {
      waiting.faceUp = true
      flipped.push(below)
    }
  })

  const run = state.run
  state.run++
  let scoreDelta = state.run
  if (rowAndPlace(position).row === 0) {
    // The peak cards are the first row; this one is gone now, so count what is left of them.
    const standing = ROW_SIZES[0] - [0, 1, 2].filter((peak) => state.peaks[peak].length === 0).length
    scoreDelta += standing === 0 ? LAST_PEAK_BONUS : PEAK_BONUS
  }
  state.score += scoreDelta

  finish(state, { kind: 'play', from: fromId, flipped, run, scoreDelta })
  return true
}

/**
 * The tap shortcut: an uncovered card goes to the waste if it can.
 * @param {TriPeaksState} state
 * @param {string} fromId
 */
export function play(state, fromId) {
  return move(state, fromId, 'waste')
}

/**
 * Turns the next card of the stock onto the waste, at a cost, ending the run.
 * @param {TriPeaksState} state
 */
export function draw(state) {
  if (state.status !== 'playing' || state.stock.length === 0) return false
  const card = /** @type {Card} */ (state.stock.pop())
  card.faceUp = true
  state.waste.push(card)
  const run = state.run
  state.run = 0
  state.score += DRAW_SCORE
  finish(state, { kind: 'draw', run, scoreDelta: DRAW_SCORE })
  return true
}

/**
 * Reverses the last change, score and run included.
 * @param {TriPeaksState} state
 */
export function undo(state) {
  const record = state.history.pop()
  if (!record) return false

  const card = /** @type {Card} */ (state.waste.pop())
  if (record.kind === 'draw') {
    card.faceUp = false
    state.stock.push(card)
  } else {
    for (const position of record.flipped ?? []) state.peaks[position][0].faceUp = false
    getPile(state, /** @type {string} */ (record.from)).push(card)
  }

  state.run = record.run
  state.score -= record.scoreDelta
  if (record.won) {
    state.status = 'playing'
    for (const card of state.stock) card.faceUp = false
  }
  return true
}

/**
 * True once the stock is spent and no uncovered card goes on the waste.
 * @param {TriPeaksState} state
 */
export function isStuck(state) {
  if (state.status !== 'playing' || state.stock.length > 0) return false
  return !PEAK_IDS.some((id) => canMove(state, id))
}

/**
 * The score a game ends on: as it stands, less 5 for every card still on the peaks if they
 * were not cleared.
 * @param {TriPeaksState} state
 */
export function finalScore(state) {
  const left = state.peaks.filter((pile) => pile.length > 0).length
  return state.score + left * LEFT_OVER_SCORE
}

/** @param {TriPeaksState} state @param {number} seconds */
export function setElapsed(state, seconds) {
  state.elapsed = seconds
}

/**
 * Debug shortcut: every card onto the waste and the game won, left unstarted so it never
 * reaches the statistics.
 * @param {TriPeaksState} state
 */
export function forceWin(state) {
  const cards = [...state.stock, ...state.waste, ...state.peaks.flat()]
  for (const card of cards) card.faceUp = true
  state.waste = cards
  state.stock = []
  state.peaks = PEAK_IDS.map(() => [])
  state.run = 0
  state.score = 0
  state.elapsed = 0
  state.moves = 0
  state.history = []
  state.started = false
  state.status = 'won'
}
