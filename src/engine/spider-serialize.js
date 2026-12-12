/**
 * Saving a Spider game and reading it back, as defensively as the Klondike save: anything that
 * does not add up to a game this build can play is thrown away in favour of a fresh deal.
 */
import { decodePile, encodeCard } from './serialize.js'
import { COLUMNS, FOUNDATIONS, createSpiderDeck, suitCount } from './spider.js'

/** @typedef {import('./spider.js').SpiderState} SpiderState */
/** @typedef {import('./spider.js').SpiderMove} SpiderMove */
/** @typedef {import('./deck.js').Card} Card */

export const SPIDER_SAVE_VERSION = 1

/** @param {SpiderState} state */
export function serializeSpider(state) {
  return {
    version: SPIDER_SAVE_VERSION,
    game: 'spider',
    gameNumber: state.gameNumber,
    suits: state.suits,
    timed: state.timed,
    stock: state.stock.map(encodeCard),
    foundations: state.foundations.map((pile) => pile.map(encodeCard)),
    tableau: state.tableau.map((column) => column.map(encodeCard)),
    score: state.score,
    elapsed: state.elapsed,
    moves: state.moves,
    status: state.status,
    started: state.started,
    history: state.history,
  }
}

const COLUMN_ID = /^t\d$/

/** @param {any} value */
const isIndex = (value, limit) => Number.isInteger(value) && value >= 0 && value < limit

/**
 * Whether a history entry is one `undo()` can act on. Shape only, as with Klondike.
 * @param {any} record
 */
function isSpiderMove(record) {
  if (!record || typeof record !== 'object') return false
  if (!Number.isFinite(record.scoreDelta)) return false
  if (record.won !== undefined && typeof record.won !== 'boolean') return false
  if (!Array.isArray(record.completions)) return false
  const completionsOk = record.completions.every(
    (/** @type {any} */ c) =>
      c && isIndex(c.column, COLUMNS) && isIndex(c.foundation, FOUNDATIONS) && typeof c.flipped === 'boolean',
  )
  if (!completionsOk) return false

  if (record.kind === 'deal') return true
  return (
    record.kind === 'move' &&
    typeof record.from === 'string' &&
    COLUMN_ID.test(record.from) &&
    typeof record.to === 'string' &&
    COLUMN_ID.test(record.to) &&
    record.from !== record.to &&
    Number.isInteger(record.count) &&
    record.count >= 1 &&
    typeof record.flipped === 'boolean'
  )
}

/**
 * @param {unknown} raw
 * @returns {SpiderState|null}
 */
export function deserializeSpider(raw) {
  if (!raw || typeof raw !== 'object') return null
  const data = /** @type {any} */ (raw)
  if (data.game !== 'spider' || data.version > SPIDER_SAVE_VERSION) return null

  const suits = suitCount(data.suits)
  const stock = decodePile(data.stock)
  const foundations = Array.isArray(data.foundations) ? data.foundations.map(decodePile) : null
  const tableau = Array.isArray(data.tableau) ? data.tableau.map(decodePile) : null

  if (!stock || !foundations || !tableau) return null
  if (foundations.length !== FOUNDATIONS || foundations.includes(null)) return null
  if (tableau.length !== COLUMNS || tableau.includes(null)) return null
  if (foundations.some((/** @type {Card[]} */ pile) => pile.length !== 0 && pile.length !== 13)) return null

  // Exactly the pack this difficulty deals: every card, once.
  const expected = createSpiderDeck(suits)
    .map((card) => card.id)
    .sort()
    .join(',')
  const actual = [stock, ...foundations, ...tableau]
    .flat()
    .map((card) => /** @type {Card} */ (card).id)
    .sort()
    .join(',')
  if (actual !== expected) return null

  const history = Array.isArray(data.history) && data.history.every(isSpiderMove) ? data.history : []

  return {
    gameNumber: Number(data.gameNumber) || 1,
    suits,
    timed: Boolean(data.timed),
    stock,
    foundations: /** @type {Card[][]} */ (foundations),
    tableau: /** @type {Card[][]} */ (tableau),
    score: Number(data.score) || 0,
    elapsed: Number(data.elapsed) || 0,
    moves: Number(data.moves) || 0,
    history,
    status: data.status === 'won' ? 'won' : 'playing',
    started: Boolean(data.started),
  }
}
