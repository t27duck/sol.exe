/**
 * Saving a TriPeaks game and reading it back. As with the other games, a snapshot that does not
 * add up to a playable game is thrown away in favour of a fresh deal.
 */
import { createDeck } from './deck.js'
import { PEAK_IDS, SIZE } from './tripeaks.js'
import { decodePile, encodeCard } from './serialize.js'

/** @typedef {import('./tripeaks.js').TriPeaksState} TriPeaksState */
/** @typedef {import('./deck.js').Card} Card */

export const TRIPEAKS_SAVE_VERSION = 1

/** @param {TriPeaksState} state */
export function serializeTriPeaks(state) {
  return {
    version: TRIPEAKS_SAVE_VERSION,
    game: 'tripeaks',
    gameNumber: state.gameNumber,
    timed: state.timed,
    stock: state.stock.map(encodeCard),
    waste: state.waste.map(encodeCard),
    peaks: state.peaks.map((pile) => pile.map(encodeCard)),
    run: state.run,
    score: state.score,
    elapsed: state.elapsed,
    moves: state.moves,
    status: state.status,
    started: state.started,
    history: state.history,
  }
}

const POSITIONS = new Set(PEAK_IDS)

/**
 * Whether a history entry is one `undo()` can act on. Shape only.
 * @param {any} record
 */
function isTriPeaksMove(record) {
  if (!record || typeof record !== 'object') return false
  if (!Number.isFinite(record.scoreDelta) || !Number.isInteger(record.run) || record.run < 0) return false
  if (record.won !== undefined && typeof record.won !== 'boolean') return false
  if (record.kind === 'draw') return true
  return (
    record.kind === 'play' &&
    POSITIONS.has(record.from) &&
    Array.isArray(record.flipped) &&
    record.flipped.every((/** @type {unknown} */ p) => Number.isInteger(p) && Number(p) >= 0 && Number(p) < SIZE)
  )
}

/**
 * @param {unknown} raw
 * @returns {TriPeaksState|null}
 */
export function deserializeTriPeaks(raw) {
  if (!raw || typeof raw !== 'object') return null
  const data = /** @type {any} */ (raw)
  if (data.game !== 'tripeaks' || data.version > TRIPEAKS_SAVE_VERSION) return null

  const stock = decodePile(data.stock)
  const waste = decodePile(data.waste)
  const peaks = Array.isArray(data.peaks) ? data.peaks.map(decodePile) : null

  if (!stock || !waste || !peaks) return null
  if (peaks.length !== SIZE || peaks.some((/** @type {Card[]|null} */ pile) => !pile || pile.length > 1)) {
    return null
  }

  const expected = createDeck()
    .map((card) => card.id)
    .sort()
    .join(',')
  const actual = [stock, waste, ...peaks]
    .flat()
    .map((card) => /** @type {Card} */ (card).id)
    .sort()
    .join(',')
  if (actual !== expected) return null

  const history = Array.isArray(data.history) && data.history.every(isTriPeaksMove) ? data.history : []

  return {
    gameNumber: Number(data.gameNumber) || 1,
    timed: Boolean(data.timed),
    stock,
    waste,
    peaks: /** @type {Card[][]} */ (peaks),
    run: Number(data.run) || 0,
    score: Number(data.score) || 0,
    elapsed: Number(data.elapsed) || 0,
    moves: Number(data.moves) || 0,
    history,
    status: data.status === 'won' ? 'won' : 'playing',
    started: Boolean(data.started),
  }
}
