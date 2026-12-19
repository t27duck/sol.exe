/**
 * Golf, presented to the app as a {@link Variant}. The rules are in `src/engine/golf.js`.
 */
import {
  COLUMN_SIZE,
  TABLEAU_IDS,
  canMove,
  canRecycle,
  canTake,
  createGolf,
  draw,
  drawRefusal,
  forceWin,
  getPile,
  isStuck,
  move,
  pileKind,
  play,
  setElapsed,
  undo,
} from '../engine/golf.js'
import { PASS_LIMITS, passLimit } from '../engine/pyramid.js'
import { deserializeGolf, serializeGolf } from '../engine/golf-serialize.js'
import { CARD_RATIO, cardOffsets } from '../ui/layout.js'
import { field, fieldset } from '../ui/dialogs.js'
import { gatheredCascade, gatheredOffsets, gatheredOrder, withGatherPiles } from './gather.js'

/** @typedef {import('./variant.js').Variant} Variant */
/** @typedef {import('../engine/golf.js').GolfState} GolfState */
/** @typedef {import('../ui/layout.js').Layout} Layout */

/** All as fractions of the card width or height, as in `layout.js`. */
const GAP_X = 0.14 // between columns, of card width, at their tightest
const GAP_X_MAX = 0.4 // and the furthest they spread on a board wider than they need
const MARGIN_X = 0.2 // at each side of the board, of card width
const PAD_Y = 0.1 // above and below, of card height
const FAN = 0.19 // between the cards of a column, of card height: enough to show each corner
const ROW_GAP = 0.5 // the least room between a full column and the stock, of card height
const COUNT_H = 0.3 // the stock's count underneath it, of card height
const WASTE_GAP = 0.28 // between the stock and the waste, of card width
const MAX_CARD_W = 170
const MIN_CARD_W = 26

/**
 * The Windows Entertainment Pack's board: seven columns of five across the top, fanned down just
 * far enough to show each card's corner, and the stock and waste in the bottom left-hand corner
 * with the cards left in the stock counted underneath.
 *
 * The columns never grow, so the board is sized for five cards in each and nothing moves after
 * the deal. On a tall board the stock and waste keep to the bottom, as in Windows, and the room
 * opens up between them and the columns.
 * @param {number} width
 * @param {number} height
 * @returns {Layout}
 */
export function golfLayout(width, height) {
  const count = TABLEAU_IDS.length
  const byWidth = width / (count + (count - 1) * GAP_X + 2 * MARGIN_X)
  const tall = 2 * PAD_Y + 1 + (COLUMN_SIZE - 1) * FAN + ROW_GAP + 1 + COUNT_H
  const byHeight = height / (CARD_RATIO * tall)

  const cardW = Math.max(MIN_CARD_W, Math.min(byWidth, byHeight, MAX_CARD_W))
  const cardH = cardW * CARD_RATIO
  const gapX = Math.min(cardW * GAP_X_MAX, Math.max(cardW * GAP_X, (width - count * cardW) / (count + 1)))
  const columnsWidth = count * cardW + (count - 1) * gapX
  const left = (width - columnsWidth) / 2
  const originY = cardH * PAD_Y

  /** @type {Record<string, { x: number, y: number }>} */
  const piles = {}
  TABLEAU_IDS.forEach((id, index) => {
    piles[id] = { x: left + index * (cardW + gapX), y: originY }
  })

  const lowest = originY + cardH * (1 + (COLUMN_SIZE - 1) * FAN + ROW_GAP)
  const bottomY = Math.max(lowest, height - originY - cardH * (1 + COUNT_H))
  piles.stock = { x: left, y: bottomY }
  piles.waste = { x: left + cardW * (1 + WASTE_GAP), y: bottomY }

  // The cards left in the stock, counted underneath it.
  const panel = { x: left, y: bottomY + cardH, width: cardW, height: cardH * COUNT_H }

  const fan = cardH * FAN
  return { cardW, cardH, gapX, fanUp: fan, fanDown: fan, wasteFan: 0, piles, panel }
}

/** @param {string} pileId */
function pileLabel(pileId) {
  if (pileId === 'stock') return 'Stock'
  if (pileId === 'waste') return 'Waste'
  return `Column ${Number(pileId.slice(1)) + 1}`
}

/** @param {number} limit */
const passesLabel = (limit) => ({ 1: 'Once', 3: 'Three times', 0: 'Unlimited' })[limit] ?? String(limit)

/** @type {Variant} */
export const golf = {
  id: 'golf',
  name: 'Golf',
  title: 'Golf',
  blurb: 'Golf solitaire: clear seven columns by playing cards one higher or lower.',

  deal: (settings, gameNumber) =>
    createGolf({
      gameNumber,
      timed: settings.timed,
      wrap: settings.golfWrap,
      kingsBlock: settings.golfKingsBlock,
      maxPasses: settings.golfPasses,
    }),
  dealSettings: ['golfWrap', 'golfKingsBlock', 'golfPasses', 'timed'],
  rulesOf: (/** @type {GolfState} */ state) => ({
    golfWrap: state.wrap,
    golfKingsBlock: state.kingsBlock,
    golfPasses: state.maxPasses,
    timed: state.timed,
  }),
  serialize: serializeGolf,
  deserialize: deserializeGolf,

  allCards: (/** @type {GolfState} */ state) => [...state.stock, ...state.waste, ...state.tableau.flat()],
  pileIds: ['stock', 'waste', ...TABLEAU_IDS],
  dropTargetIds: ['waste'],
  getPile,
  pileKind,
  pileLabel,

  canTake,
  canMove,
  move,
  draw,
  drawRefusal,
  sendToFoundation: play,
  // A card has only one place to go, so touching it plays it.
  tapPlay: play,
  undo,
  isStuck,
  stockMarker(/** @type {GolfState} */ state) {
    if (canRecycle(state)) return 'recyclable'
    return state.stock.length === 0 ? 'dead' : null
  },
  setElapsed,
  forceWin,

  computeLayout(width, height, /** @type {GolfState} */ state) {
    const layout = golfLayout(width, height)
    // Won, the cards are put away into four suit piles across the top for the cascade.
    return state.status === 'won' ? withGatherPiles(layout, width) : layout
  },
  navigation: {
    getPile,
    topRow: ['stock', 'waste'],
    columns: TABLEAU_IDS,
    columnOf: { stock: 0, waste: 1 },
    rowBelow: true,
  },
  cardOffsets(layout, pileId, pile, /** @type {GolfState} */ state) {
    if (state.status === 'won') return gatheredOffsets(layout, pileId, pile)
    return cardOffsets(layout, pileId, pile, 1)
  },
  stackOrder: (/** @type {GolfState} */ state) => (state.status === 'won' ? gatheredOrder(golf.allCards(state)) : null),
  // The suit piles sit in the middle of the board, not at its right-hand edge, so the cards go
  // either way at even odds, as Spider's do.
  cascadeRightChance: 0.5,
  cascadeCards: (/** @type {GolfState} */ state) => gatheredCascade(golf.allCards(state)),

  // The score is golf's, so the lower the better, and the statistics keep the lowest.
  scoreText: (/** @type {GolfState} */ state) => `Score: ${state.score}`,
  panel: (/** @type {GolfState} */ state) => [['', String(state.stock.length)]],
  winMessage: (/** @type {GolfState} */ state) =>
    `You cleared every column with a score of ${state.score}. Deal again?`,
  bestScore: (/** @type {GolfState} */ state) => state.score,
  lowScoreWins: true,

  options: {
    build: (settings, common) => [
      fieldset('Passes through the deck', [
        ...PASS_LIMITS.map((limit) =>
          field('radio', 'passes', passesLabel(limit), passLimit(settings.golfPasses) === limit, String(limit)),
        ),
      ]),
      fieldset('Options', [
        field('checkbox', 'golfWrap', 'Wrap King and Ace', settings.golfWrap),
        field('checkbox', 'golfKingsBlock', 'Nothing plays on a King', settings.golfKingsBlock),
        ...common,
      ]),
    ],
    read: ({ radio, checkbox }, settings) => ({
      golfPasses: passLimit(Number(radio('passes') ?? settings.golfPasses)),
      golfWrap: checkbox('golfWrap'),
      golfKingsBlock: checkbox('golfKingsBlock'),
    }),
  },
}
