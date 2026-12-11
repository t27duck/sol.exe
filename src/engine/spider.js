/**
 * Spider: two packs, ten columns, and the aim of building each suit down from King to Ace in
 * one column, at which point the run leaves the table by itself.
 *
 * - The deal is 54 cards to the columns (six to each of the first four, five to the rest) with
 *   only the last of each turned up, and 50 to the stock.
 * - Any card may go on a card one rank higher, whatever its suit; only a run of one suit may be
 *   picked up and moved together. An empty column takes anything.
 * - Clicking the stock deals one card to every column, but not while any column is empty.
 * - The difficulty is how many suits the 104 cards are drawn from: one, two or four.
 *
 * Scoring is Windows Spider's: 500 to start, a point off for every move or deal, and 100 back
 * for every suit completed. Like the Klondike engine, every change records how to undo itself,
 * points included.
 */
import { ACE, KING, SUITS, createCard } from './deck.js'
import { createRng, randomGameNumber, shuffle } from './rng.js'

/** @typedef {import('./deck.js').Card} Card */
/** @typedef {import('./deck.js').Rank} Rank */
/** @typedef {import('./deck.js').Suit} Suit */
/** @typedef {1|2|4} SuitCount */
/** @typedef {'stock'|'foundation'|'tableau'} PileKind */

/**
 * A finished suit leaving column `column` for foundation `foundation`, and whether that turned
 * up the card underneath.
 * @typedef {{ column: number, foundation: number, flipped: boolean }} Completion
 */

/**
 * @typedef {object} SpiderMove
 * @property {'move'|'deal'} kind
 * @property {string} [from]
 * @property {string} [to]
 * @property {number} [count]
 * @property {boolean} [flipped] whether the move turned up a card in the source column
 * @property {Completion[]} completions suits the change finished, in the order they went
 * @property {number} scoreDelta points actually applied, after clamping
 * @property {boolean} [won]
 */

/**
 * @typedef {object} SpiderState
 * @property {number} gameNumber
 * @property {SuitCount} suits
 * @property {boolean} timed
 * @property {Card[]} stock
 * @property {Card[][]} foundations eight, each empty or holding a finished suit, King on top
 * @property {Card[][]} tableau ten columns
 * @property {number} score
 * @property {number} elapsed
 * @property {number} moves
 * @property {SpiderMove[]} history
 * @property {'playing'|'won'} status
 * @property {boolean} started
 */

export const COLUMNS = 10
export const FOUNDATIONS = 8
export const TABLEAU_IDS = Array.from({ length: COLUMNS }, (_, index) => `t${index}`)
export const FOUNDATION_IDS = Array.from({ length: FOUNDATIONS }, (_, index) => `f${index}`)

export const STARTING_SCORE = 500
export const MOVE_SCORE = -1
export const SUIT_SCORE = 100

/** @type {SuitCount[]} */
export const SUIT_COUNTS = [1, 2, 4]

/** The suits each difficulty deals from. Two suits is one red and one black. */
const SUITS_FOR = { 1: ['S'], 2: ['S', 'H'], 4: SUITS }

/**
 * @param {unknown} value
 * @returns {SuitCount} the value if it is a difficulty Spider offers, or one suit
 */
export function suitCount(value) {
  return SUIT_COUNTS.includes(/** @type {SuitCount} */ (value)) ? /** @type {SuitCount} */ (value) : 1
}

/**
 * The 104 cards, as eight runs of Ace to King spread evenly over the chosen suits. Each card
 * gets a copy number so its id is unique in the pack.
 * @param {SuitCount} suits
 * @returns {Card[]}
 */
export function createSpiderDeck(suits) {
  const chosen = /** @type {Suit[]} */ (SUITS_FOR[suits])
  const copies = FOUNDATIONS / chosen.length
  /** @type {Card[]} */
  const deck = []
  for (const suit of chosen) {
    for (let copy = 0; copy < copies; copy++) {
      for (let rank = ACE; rank <= KING; rank++) {
        deck.push(createCard(/** @type {Rank} */ (rank), suit, false, copy))
      }
    }
  }
  return deck
}

/**
 * @param {string} pileId
 * @returns {PileKind}
 */
export function pileKind(pileId) {
  if (pileId === 'stock') return 'stock'
  if (/^f[0-7]$/.test(pileId)) return 'foundation'
  if (/^t\d$/.test(pileId)) return 'tableau'
  throw new Error(`unknown pile id: ${pileId}`)
}

/**
 * @param {SpiderState} state
 * @param {string} pileId
 * @returns {Card[]}
 */
export function getPile(state, pileId) {
  switch (pileKind(pileId)) {
    case 'stock':
      return state.stock
    case 'foundation':
      return state.foundations[Number(pileId.slice(1))]
    default:
      return state.tableau[Number(pileId.slice(1))]
  }
}

/** @param {Card[]} pile @returns {Card|undefined} */
const topOf = (pile) => pile[pile.length - 1]

/**
 * @param {{ gameNumber?: number, suits?: SuitCount, timed?: boolean }} [options]
 * @returns {SpiderState}
 */
export function createSpider(options = {}) {
  const gameNumber = options.gameNumber ?? randomGameNumber()
  const suits = suitCount(options.suits)
  const deck = shuffle(createSpiderDeck(suits), createRng(gameNumber))

  /** @type {Card[][]} */
  const tableau = []
  for (let column = 0; column < COLUMNS; column++) {
    const cards = deck.splice(0, column < 4 ? 6 : 5)
    cards[cards.length - 1].faceUp = true
    tableau.push(cards)
  }

  return {
    gameNumber,
    suits,
    timed: options.timed ?? false,
    stock: deck,
    foundations: FOUNDATION_IDS.map(() => []),
    tableau,
    score: STARTING_SCORE,
    elapsed: 0,
    moves: 0,
    history: [],
    status: 'playing',
    started: false,
  }
}

/**
 * Applies a point change, never going below zero, and returns what was actually applied.
 * @param {SpiderState} state
 * @param {number} delta
 */
function addScore(state, delta) {
  const before = state.score
  state.score = Math.max(0, before + delta)
  return state.score - before
}

/**
 * Whether `lower` may sit on `upper` as part of a run that moves together.
 * @param {Card} lower
 * @param {Card} upper
 */
const continuesRun = (lower, upper) =>
  upper.faceUp && lower.faceUp && lower.suit === upper.suit && lower.rank === upper.rank - 1

/**
 * Whether the cards from `index` to the top of a column are a run of one suit.
 * @param {Card[]} column
 * @param {number} index
 */
export function isSuitedRun(column, index) {
  const card = column[index]
  if (!card || !card.faceUp) return false
  for (let i = index; i < column.length - 1; i++) {
    if (!continuesRun(column[i + 1], column[i])) return false
  }
  return true
}

/**
 * @param {SpiderState} state
 * @param {string} fromId
 * @param {number} count
 */
export function canTake(state, fromId, count) {
  if (pileKind(fromId) !== 'tableau') return false
  const pile = getPile(state, fromId)
  if (count < 1 || count > pile.length) return false
  return isSuitedRun(pile, pile.length - count)
}

/**
 * @param {SpiderState} state
 * @param {string} fromId
 * @param {string} toId
 * @param {number} [count]
 */
export function canMove(state, fromId, toId, count = 1) {
  if (state.status !== 'playing' || fromId === toId) return false
  if (pileKind(toId) !== 'tableau') return false
  if (!canTake(state, fromId, count)) return false

  const from = getPile(state, fromId)
  const moving = from[from.length - count]
  const target = topOf(getPile(state, toId))
  if (!target) return true
  return target.faceUp && target.rank === moving.rank + 1
}

/** @param {SpiderState} state */
export function isWon(state) {
  return state.foundations.every((pile) => pile.length === 13)
}

/**
 * Turns the top card of a column up if it is face down.
 * @param {Card[]} column
 * @returns {boolean} whether it turned one
 */
function exposeTop(column) {
  const top = topOf(column)
  if (!top || top.faceUp) return false
  top.faceUp = true
  return true
}

/**
 * Takes a finished King-to-Ace run off the top of a column, if there is one.
 * @param {SpiderState} state
 * @param {number} column
 * @returns {Completion|null}
 */
function completeRun(state, column) {
  const pile = state.tableau[column]
  if (pile.length < 13) return null
  const start = pile.length - 13
  if (pile[start].rank !== KING || !isSuitedRun(pile, start)) return null

  const foundation = state.foundations.findIndex((cards) => cards.length === 0)
  if (foundation === -1) return null

  // Stored King on top, so a finished suit shows its King.
  state.foundations[foundation] = pile.splice(start, 13).reverse()
  const flipped = exposeTop(pile)
  return { column, foundation, flipped }
}

/**
 * Finishes the game if it is won, and records the change.
 * @param {SpiderState} state
 * @param {SpiderMove} record
 */
function finish(state, record) {
  for (let i = 0; i < record.completions.length; i++) {
    record.scoreDelta += addScore(state, SUIT_SCORE)
  }
  if (isWon(state)) {
    state.status = 'won'
    record.won = true
  }
  state.moves++
  state.started = true
  state.history.push(record)
}

/**
 * @param {SpiderState} state
 * @param {string} fromId
 * @param {string} toId
 * @param {number} [count]
 * @returns {boolean} whether the move was legal and applied
 */
export function move(state, fromId, toId, count = 1) {
  if (!canMove(state, fromId, toId, count)) return false

  const from = getPile(state, fromId)
  const to = getPile(state, toId)
  to.push(...from.splice(from.length - count, count))
  const flipped = exposeTop(from)

  /** @type {SpiderMove} */
  const record = {
    kind: 'move',
    from: fromId,
    to: toId,
    count,
    flipped,
    completions: [],
    scoreDelta: addScore(state, MOVE_SCORE),
  }
  const completion = completeRun(state, Number(toId.slice(1)))
  if (completion) record.completions.push(completion)

  finish(state, record)
  return true
}

/**
 * Why the stock cannot be dealt right now, or `null` if it can.
 * @param {SpiderState} state
 * @returns {string|null}
 */
export function dealRefusal(state) {
  if (state.status !== 'playing' || state.stock.length === 0) return null
  if (state.tableau.some((column) => column.length === 0)) {
    return 'Fill every column before dealing more cards.'
  }
  return null
}

/** @param {SpiderState} state */
export function canDeal(state) {
  return state.status === 'playing' && state.stock.length > 0 && dealRefusal(state) === null
}

/**
 * Deals a card face up onto every column.
 * @param {SpiderState} state
 * @returns {boolean} whether it dealt
 */
export function deal(state) {
  if (!canDeal(state)) return false

  for (const column of state.tableau) {
    const card = /** @type {Card} */ (state.stock.pop())
    card.faceUp = true
    column.push(card)
  }

  /** @type {SpiderMove} */
  const record = { kind: 'deal', completions: [], scoreDelta: addScore(state, MOVE_SCORE) }
  for (let column = 0; column < COLUMNS; column++) {
    const completion = completeRun(state, column)
    if (completion) record.completions.push(completion)
  }

  finish(state, record)
  return true
}

/**
 * Reverses the last change, score included.
 * @param {SpiderState} state
 * @returns {boolean} whether there was anything to undo
 */
export function undo(state) {
  const record = state.history.pop()
  if (!record) return false

  // Finished suits go back first, last one first, so the columns are as the move left them.
  for (const { column, foundation, flipped } of [...record.completions].reverse()) {
    const pile = state.tableau[column]
    if (flipped) /** @type {Card} */ (topOf(pile)).faceUp = false
    pile.push(...state.foundations[foundation].reverse())
    state.foundations[foundation] = []
  }

  if (record.kind === 'deal') {
    for (let column = COLUMNS - 1; column >= 0; column--) {
      const card = /** @type {Card} */ (state.tableau[column].pop())
      card.faceUp = false
      state.stock.push(card)
    }
  } else {
    const from = getPile(state, /** @type {string} */ (record.from))
    const to = getPile(state, /** @type {string} */ (record.to))
    if (record.flipped) /** @type {Card} */ (topOf(from)).faceUp = false
    const count = /** @type {number} */ (record.count)
    from.push(...to.splice(to.length - count, count))
  }

  state.score -= record.scoreDelta
  if (record.won) state.status = 'playing'
  return true
}

/**
 * True when the stock is spent and nothing on the table can move. Moving a whole column into
 * an empty one is legal, but it only ever trades one empty column for another, so it does not
 * count.
 * @param {SpiderState} state
 */
export function isStuck(state) {
  if (state.status !== 'playing' || state.stock.length > 0) return false

  for (const from of TABLEAU_IDS) {
    const pile = getPile(state, from)
    for (let count = 1; count <= pile.length; count++) {
      if (!canTake(state, from, count)) break
      for (const to of TABLEAU_IDS) {
        if (count === pile.length && getPile(state, to).length === 0) continue
        if (canMove(state, from, to, count)) return false
      }
    }
  }
  return true
}

/** @param {SpiderState} state @param {number} seconds */
export function setElapsed(state, seconds) {
  state.elapsed = seconds
}

/**
 * Debug shortcut: completes every suit and declares the game won, leaving it unstarted so it
 * never reaches the statistics.
 * @param {SpiderState} state
 */
export function forceWin(state) {
  const cards = [...state.stock, ...state.foundations.flat(), ...state.tableau.flat()]
  for (const card of cards) card.faceUp = true

  // Deal the cards out into eight finished suits, one copy of each rank apiece, stored the way
  // a completed run is: Ace at the bottom, King on top.
  /** @type {Map<string, Card[]>} */
  const bySuitAndRank = new Map()
  for (const card of cards) {
    const key = `${card.suit}${card.rank}`
    bySuitAndRank.set(key, [...(bySuitAndRank.get(key) ?? []), card])
  }
  /** @type {Card[][]} */
  const foundations = []
  for (const suit of SUITS) {
    while (bySuitAndRank.get(`${suit}${ACE}`)?.length) {
      const run = []
      for (let rank = ACE; rank <= KING; rank++) {
        run.push(/** @type {Card} */ (bySuitAndRank.get(`${suit}${rank}`)?.pop()))
      }
      foundations.push(run)
    }
  }

  state.stock = []
  state.tableau = TABLEAU_IDS.map(() => [])
  state.foundations = foundations
  state.score = STARTING_SCORE
  state.elapsed = 0
  state.moves = 0
  state.history = []
  state.started = false
  state.status = 'won'
}
