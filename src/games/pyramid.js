/**
 * Pyramid, presented to the app as a {@link Variant}. The rules are in `src/engine/pyramid.js`.
 */
import {
  DISCARD_ID,
  PASS_LIMITS,
  PYRAMID_IDS,
  ROWS,
  canMove,
  canRecycle,
  canTake,
  createPyramid,
  draw,
  forceWin,
  getPile,
  isStuck,
  move,
  passLimit,
  pileKind,
  positionOf,
  removeKing,
  rowAndPlace,
  setElapsed,
  undo,
} from '../engine/pyramid.js'
import { KING } from '../engine/deck.js'
import { deserializePyramid, serializePyramid } from '../engine/pyramid-serialize.js'
import { CARD_RATIO, cardOffsets } from '../ui/layout.js'
import { field, fieldset } from '../ui/dialogs.js'

/** @typedef {import('./variant.js').Variant} Variant */
/** @typedef {import('../engine/pyramid.js').PyramidState} PyramidState */
/** @typedef {import('../ui/layout.js').Layout} Layout */

/** All as fractions of the card width or height, as in `layout.js`. */
const GAP_X = 0.12 // between cards in a row, of card width
const PAD_Y = 0.1 // above the pyramid, of card height
const ROW_STEP = 0.5 // how far each row of the pyramid sits below the last, of card height
const ROW_GAP = 0.3 // between the pyramid and the stock below it, of card height
const WASTE_FAN = 0.3 // between the waste's fanned cards in draw three, of card width
const MAX_CARD_W = 170
const MIN_CARD_W = 26

/** The pyramid's rows, top to bottom, as pile ids. */
const ROW_IDS = Array.from({ length: ROWS }, (_, row) =>
  Array.from({ length: row + 1 }, (_, place) => PYRAMID_IDS[positionOf(row, place)]),
)

/**
 * The pyramid centred across the top, each row half a card lower than the last and half a card
 * further out, with the stock and waste under its left-hand corner and the discard pile under
 * its right.
 * @param {number} width
 * @param {number} height
 * @returns {Layout}
 */
export function pyramidLayout(width, height) {
  // Seven cards across the base, and a pyramid of seven half-overlapping rows over a row of piles.
  const byWidth = width / (ROWS + (ROWS + 1) * GAP_X)
  const tall = 1 + (ROWS - 1) * ROW_STEP + ROW_GAP + 1 + 2 * PAD_Y
  const byHeight = height / (CARD_RATIO * tall)
  const cardW = Math.max(MIN_CARD_W, Math.min(byWidth, byHeight, MAX_CARD_W))
  const cardH = cardW * CARD_RATIO
  const gapX = cardW * GAP_X
  const step = cardW + gapX
  const originY = cardH * PAD_Y

  /** @type {Record<string, { x: number, y: number }>} */
  const piles = {}
  ROW_IDS.forEach((ids, row) => {
    const rowWidth = ids.length * step - gapX
    const left = (width - rowWidth) / 2
    ids.forEach((id, place) => {
      piles[id] = { x: left + place * step, y: originY + row * ROW_STEP * cardH }
    })
  })

  const base = ROW_IDS[ROWS - 1]
  const bottomY = originY + cardH * (1 + (ROWS - 1) * ROW_STEP + ROW_GAP)
  piles.stock = { x: piles[base[0]].x, y: bottomY }
  piles.waste = { x: piles[base[1]].x, y: bottomY }
  piles[DISCARD_ID] = { x: piles[base[ROWS - 1]].x, y: bottomY }

  return { cardW, cardH, gapX, fanUp: 0, fanDown: 0, wasteFan: cardW * WASTE_FAN, piles }
}

/** @param {string} pileId */
function pileLabel(pileId) {
  if (pileId === 'stock') return 'Stock'
  if (pileId === 'waste') return 'Waste'
  if (pileId === DISCARD_ID) return 'Discard'
  const { row, place } = rowAndPlace(Number(pileId.slice(1)))
  return `Row ${row + 1}, card ${place + 1}`
}

/** @param {number} limit */
const passesLabel = (limit) => ({ 1: 'Once', 3: 'Three times', 0: 'Unlimited' })[limit] ?? String(limit)

/** @type {Variant} */
export const pyramid = {
  id: 'pyramid',
  name: 'Pyramid',
  title: 'Pyramid',
  blurb: 'Pyramid solitaire: clear the pyramid by pairing cards that add up to 13.',

  deal: (settings, gameNumber) =>
    createPyramid({
      gameNumber,
      timed: settings.timed,
      drawCount: settings.pyramidDraw,
      maxPasses: passLimit(settings.pyramidPasses),
    }),
  dealSettings: ['pyramidDraw', 'pyramidPasses', 'timed'],
  rulesOf: (/** @type {PyramidState} */ state) => ({
    pyramidDraw: state.drawCount,
    pyramidPasses: state.maxPasses,
    timed: state.timed,
  }),
  serialize: serializePyramid,
  deserialize: deserializePyramid,

  allCards: (/** @type {PyramidState} */ state) => [
    ...state.stock,
    ...state.waste,
    ...state.discard,
    ...state.pyramid.flat(),
  ],
  // Stacking order: each row of the pyramid lies over the one above it.
  pileIds: ['stock', 'waste', DISCARD_ID, ...PYRAMID_IDS],
  dropTargetIds: ['waste', DISCARD_ID, ...PYRAMID_IDS],
  getPile,
  pileKind,
  pileLabel,

  canTake,
  canMove,
  move,
  draw,
  sendToFoundation: removeKing,
  tapPlay(/** @type {PyramidState} */ state, pileId) {
    const top = getPile(state, pileId).at(-1)
    return top?.rank === KING && removeKing(state, pileId)
  },
  undo,
  isStuck,
  stockMarker(/** @type {PyramidState} */ state) {
    if (canRecycle(state)) return 'recyclable'
    return state.stock.length === 0 && state.waste.length > 0 ? 'dead' : null
  },
  setElapsed,
  forceWin,

  computeLayout: (width, height) => pyramidLayout(width, height),
  navigation: {
    getPile,
    topRow: [],
    columns: [],
    columnOf: {},
    grid: [...ROW_IDS, ['stock', 'waste', DISCARD_ID]],
    start: ROW_IDS[ROWS - 1][0],
  },
  // Every pile shows just its top card, but for the waste, which fans its last three in draw three
  // the way Klondike's does.
  cardOffsets: (layout, pileId, pile, /** @type {PyramidState} */ state) =>
    pileId === 'waste'
      ? cardOffsets(layout, pileId, pile, state.drawCount)
      : pile.map(() => ({ x: 0, y: 0 })),
  // The discard pile's top card first, and down through the pile.
  cascadeCards: (/** @type {PyramidState} */ state) => [...state.discard].reverse(),

  scoreText: (/** @type {PyramidState} */ state) => `Score: ${state.score}`,
  winMessage: (/** @type {PyramidState} */ state) =>
    `You cleared the pyramid with ${state.score} points. Deal again?`,
  bestScore: (/** @type {PyramidState} */ state) => state.score,

  options: {
    build: (settings, common) => [
      fieldset('Draw', [
        field('radio', 'draw', 'Draw one', settings.pyramidDraw === 1, '1'),
        field('radio', 'draw', 'Draw three', settings.pyramidDraw !== 1, '3'),
      ]),
      fieldset(
        'Passes through the deck',
        PASS_LIMITS.map((limit) =>
          field('radio', 'passes', passesLabel(limit), passLimit(settings.pyramidPasses) === limit, String(limit)),
        ),
      ),
      fieldset('Options', common),
    ],
    read: ({ radio }, settings) => ({
      pyramidDraw: radio('draw') === '1' ? 1 : 3,
      pyramidPasses: passLimit(Number(radio('passes') ?? settings.pyramidPasses)),
    }),
  },
}
