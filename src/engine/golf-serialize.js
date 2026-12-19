/**
 * Saving a Golf game and reading it back. As with the other games, a snapshot that does not add
 * up to a playable game is thrown away in favour of a fresh deal.
 */
import { createDeck } from './deck.js'
import { COLUMNS, COLUMN_SIZE, TABLEAU_IDS, scoreOf } from './golf.js'
import { passLimit } from './pyramid.js'
import { decodePile, encodeCard } from './serialize.js'

/** @typedef {import('./golf.js').GolfState} GolfState */
/** @typedef {import('./deck.js').Card} Card */

export const GOLF_SAVE_VERSION = 1

/** @param {GolfState} state */
export function serializeGolf(state) {
  return {
    version: GOLF_SAVE_VERSION,
    game: 'golf',
    gameNumber: state.gameNumber,
    timed: state.timed,
    wrap: state.wrap,
    kingsBlock: state.kingsBlock,
    maxPasses: state.maxPasses,
    passes: state.passes,
    stock: state.stock.map(encodeCard),
    waste: state.waste.map(encodeCard),
    tableau: state.tableau.map((column) => column.map(encodeCard)),
    elapsed: state.elapsed,
    moves: state.moves,
    status: state.status,
    started: state.started,
    history: state.history,
  }
}

const COLUMN_IDS = new Set(TABLEAU_IDS)

/**
 * Whether a history entry is one `undo()` can act on. Shape only.
 * @param {any} record
 */
function isGolfMove(record) {
  if (!record || typeof record !== 'object') return false
  if (record.won !== undefined && typeof record.won !== 'boolean') return false
  if (record.kind === 'draw') return true
  if (record.kind === 'recycle') return Number.isInteger(record.count) && record.count > 0
  return record.kind === 'play' && COLUMN_IDS.has(record.from)
}

/**
 * @param {unknown} raw
 * @returns {GolfState|null}
 */
export function deserializeGolf(raw) {
  if (!raw || typeof raw !== 'object') return null
  const data = /** @type {any} */ (raw)
  if (data.game !== 'golf' || data.version > GOLF_SAVE_VERSION) return null

  const stock = decodePile(data.stock)
  const waste = decodePile(data.waste)
  const tableau = Array.isArray(data.tableau) ? data.tableau.map(decodePile) : null

  if (!stock || !waste || !tableau || waste.length === 0) return null
  if (
    tableau.length !== COLUMNS ||
    tableau.some((/** @type {Card[]|null} */ column) => !column || column.length > COLUMN_SIZE)
  ) {
    return null
  }

  const expected = createDeck()
    .map((card) => card.id)
    .sort()
    .join(',')
  const actual = [stock, waste, ...tableau]
    .flat()
    .map((card) => /** @type {Card} */ (card).id)
    .sort()
    .join(',')
  if (actual !== expected) return null

  const history = Array.isArray(data.history) && data.history.every(isGolfMove) ? data.history : []

  /** @type {GolfState} */
  const state = {
    gameNumber: Number(data.gameNumber) || 1,
    timed: Boolean(data.timed),
    wrap: Boolean(data.wrap),
    kingsBlock: Boolean(data.kingsBlock),
    maxPasses: passLimit(data.maxPasses),
    passes: Math.max(0, Math.trunc(Number(data.passes)) || 0),
    stock,
    waste,
    tableau: /** @type {Card[][]} */ (tableau),
    score: 0,
    elapsed: Number(data.elapsed) || 0,
    moves: Number(data.moves) || 0,
    history,
    status: data.status === 'won' ? 'won' : 'playing',
    started: Boolean(data.started),
  }
  state.score = scoreOf(state)
  return state
}
