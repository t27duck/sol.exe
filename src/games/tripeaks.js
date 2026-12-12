/**
 * TriPeaks, presented to the app as a {@link Variant}. The rules are in `src/engine/tripeaks.js`.
 */
import {
  ACROSS,
  PEAK_IDS,
  ROW_SIZES,
  ROW_STARTS,
  canMove,
  canTake,
  createTriPeaks,
  draw,
  finalScore,
  forceWin,
  getPile,
  isStuck,
  move,
  pileKind,
  play,
  rowAndPlace,
  setElapsed,
  undo,
} from '../engine/tripeaks.js'
import { deserializeTriPeaks, serializeTriPeaks } from '../engine/tripeaks-serialize.js'
import { CARD_RATIO } from '../ui/layout.js'
import { fieldset } from '../ui/dialogs.js'
import { gatheredCascade, gatheredOffsets, gatheredOrder, withGatherPiles } from './gather.js'

/** @typedef {import('./variant.js').Variant} Variant */
/** @typedef {import('../engine/tripeaks.js').TriPeaksState} TriPeaksState */
/** @typedef {import('../ui/layout.js').Layout} Layout */

/** All as fractions of the card width or height, as in `layout.js`. */
const GAP_X = 0 // between cards side by side: as in Windows, the base runs edge to edge
const MARGIN_X = 0.06 // at each side of the board, of card width
const PAD_Y = 0.1 // above and below, of card height
const ROW_STEP = 0.43 // how far each row of the peaks sits below the last, of card height
const ROW_GAP = 0.13 // between the base and the stock and waste, of card height
const MAX_CARD_W = 170
const MIN_CARD_W = 26

/** Where the stock and waste sit, in the same card steps as the peaks: under the base's 4th and 7th cards. */
const STOCK_ACROSS = 3
const WASTE_ACROSS = 6

/** The peaks' rows, top to bottom, as pile ids. */
const ROW_IDS = ROW_SIZES.map((size, row) =>
  Array.from({ length: size }, (_, place) => PEAK_IDS[ROW_STARTS[row] + place]),
)

/**
 * Windows' board: three peaks across the top, their base ten cards wide and edge to edge, the
 * stock and waste just beneath it, and the score to the left of the stock.
 * @param {number} width
 * @param {number} height
 * @returns {Layout}
 */
export function tripeaksLayout(width, height) {
  const across = ROW_SIZES[3]
  const byWidth = width / (across + (across - 1) * GAP_X + 2 * MARGIN_X)
  const tall = 1 + (ROW_SIZES.length - 1) * ROW_STEP + ROW_GAP + 1 + 2 * PAD_Y
  const byHeight = height / (CARD_RATIO * tall)

  const cardW = Math.max(MIN_CARD_W, Math.min(byWidth, byHeight, MAX_CARD_W))
  const cardH = cardW * CARD_RATIO
  const gapX = cardW * GAP_X
  const step = cardW + gapX
  const left = (width - (across * step - gapX)) / 2
  const originY = cardH * PAD_Y

  /** @param {number} at */
  const x = (at) => left + at * step

  /** @type {Record<string, { x: number, y: number }>} */
  const piles = {}
  PEAK_IDS.forEach((id, position) => {
    piles[id] = { x: x(ACROSS[position]), y: originY + rowAndPlace(position).row * ROW_STEP * cardH }
  })
  const bottomY = originY + cardH * (1 + (ROW_SIZES.length - 1) * ROW_STEP + ROW_GAP)
  piles.stock = { x: x(STOCK_ACROSS), y: bottomY }
  piles.waste = { x: x(WASTE_ACROSS), y: bottomY }

  // The score and cards left, in the room left of the stock.
  const panel = { x: x(0), y: bottomY, width: x(STOCK_ACROSS) - x(0) - cardW * 0.1, height: cardH }

  return { cardW, cardH, gapX, fanUp: 0, fanDown: 0, wasteFan: 0, piles, panel }
}

/** @param {string} pileId */
function pileLabel(pileId) {
  if (pileId === 'stock') return 'Stock'
  if (pileId === 'waste') return 'Waste'
  const { row, place } = rowAndPlace(Number(pileId.slice(1)))
  return `Row ${row + 1}, card ${place + 1}`
}

/** @type {Variant} */
export const tripeaks = {
  id: 'tripeaks',
  name: 'TriPeaks',
  title: 'TriPeaks',
  blurb: 'TriPeaks solitaire: clear three peaks by playing cards one higher or lower.',

  deal: (settings, gameNumber) => createTriPeaks({ gameNumber, timed: settings.timed }),
  dealSettings: ['timed'],
  rulesOf: (/** @type {TriPeaksState} */ state) => ({ timed: state.timed }),
  serialize: serializeTriPeaks,
  deserialize: deserializeTriPeaks,

  allCards: (/** @type {TriPeaksState} */ state) => [...state.stock, ...state.waste, ...state.peaks.flat()],
  // Stacking order: each row of the peaks lies over the one above it.
  pileIds: ['stock', 'waste', ...PEAK_IDS],
  dropTargetIds: ['waste'],
  getPile,
  pileKind,
  pileLabel,

  canTake,
  canMove,
  move,
  draw,
  sendToFoundation: play,
  // A card has only one place to go, so touching it plays it.
  tapPlay: play,
  undo,
  isStuck,
  stockMarker: (/** @type {TriPeaksState} */ state) => (state.stock.length === 0 ? 'dead' : null),
  setElapsed,
  forceWin,

  computeLayout(width, height, /** @type {TriPeaksState} */ state) {
    const layout = tripeaksLayout(width, height)
    // Won, the cards are put away into four suit piles across the top for the cascade.
    return state.status === 'won' ? withGatherPiles(layout, width) : layout
  },
  navigation: {
    getPile,
    topRow: [],
    columns: [],
    columnOf: {},
    grid: [...ROW_IDS, ['stock', 'waste']],
    across: {
      ...Object.fromEntries(PEAK_IDS.map((id, position) => [id, ACROSS[position]])),
      stock: STOCK_ACROSS,
      waste: WASTE_ACROSS,
    },
    start: ROW_IDS[3][0],
  },
  cardOffsets: (layout, pileId, pile, /** @type {TriPeaksState} */ state) =>
    state.status === 'won' ? gatheredOffsets(layout, pileId, pile) : pile.map(() => ({ x: 0, y: 0 })),
  stackOrder: (/** @type {TriPeaksState} */ state) =>
    state.status === 'won' ? gatheredOrder(tripeaks.allCards(state)) : null,
  // The suit piles sit in the middle of the board, not at its right-hand edge, so the cards go
  // either way at even odds, as Spider's do.
  cascadeRightChance: 0.5,
  cascadeCards: (/** @type {TriPeaksState} */ state) => gatheredCascade(tripeaks.allCards(state)),

  // The score lives on the board, left of the stock, as it did in Windows. Once no move is left
  // the game is over, and it shows what the game ends on, cards left on the peaks taken off.
  scoreText: () => null,
  panel: (/** @type {TriPeaksState} */ state) => [
    ['Score:', String(isStuck(state) ? finalScore(state) : state.score)],
    ['Cards left:', String(state.stock.length)],
  ],
  winMessage: (/** @type {TriPeaksState} */ state) => `You cleared all three peaks with ${state.score} points. Deal again?`,
  bestScore: finalScore,

  options: {
    build: (_settings, common) => [fieldset('Options', common)],
    read: () => ({}),
  },
}
