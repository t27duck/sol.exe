/**
 * Saving a Pyramid game and reading it back. As with the other games, a snapshot that does not
 * add up to a playable game is thrown away in favour of a fresh deal.
 */
import { createDeck } from './deck.js'
import { PYRAMID_IDS, SIZE, passLimit } from './pyramid.js'
import { decodePile, encodeCard } from './serialize.js'

/** @typedef {import('./pyramid.js').PyramidState} PyramidState */
/** @typedef {import('./deck.js').Card} Card */

export const PYRAMID_SAVE_VERSION = 1

/** @param {PyramidState} state */
export function serializePyramid(state) {
  return {
    version: PYRAMID_SAVE_VERSION,
    game: 'pyramid',
    gameNumber: state.gameNumber,
    timed: state.timed,
    drawCount: state.drawCount,
    maxPasses: state.maxPasses,
    passes: state.passes,
    stock: state.stock.map(encodeCard),
    waste: state.waste.map(encodeCard),
    discard: state.discard.map(encodeCard),
    pyramid: state.pyramid.map((pile) => pile.map(encodeCard)),
    score: state.score,
    elapsed: state.elapsed,
    moves: state.moves,
    status: state.status,
    started: state.started,
    history: state.history,
  }
}

/** A card can only ever be taken from the waste or the pyramid. */
const SOURCE = new Set(['waste', ...PYRAMID_IDS])

/**
 * Whether a history entry is one `undo()` can act on. Shape only.
 * @param {any} record
 */
function isPyramidMove(record) {
  if (!record || typeof record !== 'object') return false
  if (!Number.isFinite(record.scoreDelta)) return false
  if (record.won !== undefined && typeof record.won !== 'boolean') return false
  switch (record.kind) {
    case 'draw':
      return record.count === undefined || [1, 2, 3].includes(record.count)
    case 'recycle':
      return Number.isInteger(record.count) && record.count >= 1 && record.count <= 52
    case 'king':
      return SOURCE.has(record.from)
    case 'pair':
      return SOURCE.has(record.from) && SOURCE.has(record.to) && record.from !== record.to
    default:
      return false
  }
}

/**
 * @param {unknown} raw
 * @returns {PyramidState|null}
 */
export function deserializePyramid(raw) {
  if (!raw || typeof raw !== 'object') return null
  const data = /** @type {any} */ (raw)
  if (data.game !== 'pyramid' || data.version > PYRAMID_SAVE_VERSION) return null

  const stock = decodePile(data.stock)
  const waste = decodePile(data.waste)
  const discard = decodePile(data.discard)
  const pyramid = Array.isArray(data.pyramid) ? data.pyramid.map(decodePile) : null

  if (!stock || !waste || !discard || !pyramid) return null
  if (pyramid.length !== SIZE || pyramid.some((/** @type {Card[]|null} */ pile) => !pile || pile.length > 1)) {
    return null
  }

  // Exactly one pack: every card, once.
  const expected = createDeck()
    .map((card) => card.id)
    .sort()
    .join(',')
  const actual = [stock, waste, discard, ...pyramid]
    .flat()
    .map((card) => /** @type {Card} */ (card).id)
    .sort()
    .join(',')
  if (actual !== expected) return null

  const history = Array.isArray(data.history) && data.history.every(isPyramidMove) ? data.history : []

  return {
    gameNumber: Number(data.gameNumber) || 1,
    timed: Boolean(data.timed),
    drawCount: data.drawCount === 1 ? 1 : 3,
    maxPasses: passLimit(data.maxPasses),
    passes: Number(data.passes) || 0,
    stock,
    waste,
    discard,
    pyramid: /** @type {Card[][]} */ (pyramid),
    score: Number(data.score) || 0,
    elapsed: Number(data.elapsed) || 0,
    moves: Number(data.moves) || 0,
    history,
    status: data.status === 'won' ? 'won' : 'playing',
    started: Boolean(data.started),
  }
}
