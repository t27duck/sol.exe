/**
 * Spider, presented to the app as a {@link Variant}. The rules are in `src/engine/spider.js`.
 */
import {
  FOUNDATION_IDS,
  SUIT_COUNTS,
  TABLEAU_IDS,
  canMove,
  canTake,
  createSpider,
  deal,
  dealRefusal,
  forceWin,
  getPile,
  isStuck,
  move,
  pileKind,
  setElapsed,
  suitCount,
  undo,
} from '../engine/spider.js'
import { deserializeSpider, serializeSpider } from '../engine/spider-serialize.js'
import { cardOffsets, columnProfile, computeLayout } from '../ui/layout.js'
import { field, fieldset } from '../ui/dialogs.js'

/** @typedef {import('./variant.js').Variant} Variant */
/** @typedef {import('../engine/spider.js').SpiderState} SpiderState */

/** How far, in card widths, each finished suit and each waiting deal overlaps the one before. */
const ROW_FAN = 0.15

/** Cards per deal from the stock: one for each column. */
const DEAL_SIZE = 10

/**
 * Windows 98's board: the columns across the top; finished suits overlapping along the bottom
 * left; the stock bottom right, laid out as one stack per deal still to come; and the score
 * box in between.
 * @type {import('../ui/layout.js').LayoutSpec}
 */
const LAYOUT = {
  columns: 10,
  tableauIds: TABLEAU_IDS,
  topRow: {
    ...Object.fromEntries(FOUNDATION_IDS.map((id, index) => [id, { column: 0, shift: index * ROW_FAN }])),
    stock: 9,
  },
  rowBelow: true,
  panel: 2.4,
  // Spider's columns run long: up to five face-down cards, a few deals, and a full suit, with
  // room to spare. There is no hard limit -- the deals land wherever they land -- so a column
  // that does outgrow this tightens its own fan, and only its own.
  reserveSteps: 18,
}

/** @param {string} pileId */
function pileLabel(pileId) {
  if (pileId === 'stock') return 'Stock'
  const number = Number(pileId.slice(1)) + 1
  return pileId[0] === 'f' ? `Finished suit ${number}` : `Column ${number}`
}

/** @type {Variant} */
export const spider = {
  id: 'spider',
  name: 'Spider',
  title: 'Spider Solitaire',
  blurb: 'Spider solitaire: build each suit from King to Ace across two packs.',

  deal: (settings, gameNumber) =>
    createSpider({ gameNumber, suits: suitCount(settings.spiderSuits), timed: settings.timed }),
  dealSettings: ['spiderSuits', 'timed'],
  rulesOf: (/** @type {SpiderState} */ state) => ({ spiderSuits: state.suits, timed: state.timed }),
  serialize: serializeSpider,
  deserialize: deserializeSpider,

  allCards: (/** @type {SpiderState} */ state) => [
    ...state.stock,
    ...state.foundations.flat(),
    ...state.tableau.flat(),
  ],
  pileIds: ['stock', ...FOUNDATION_IDS, ...TABLEAU_IDS],
  dropTargetIds: TABLEAU_IDS,
  getPile,
  pileKind,
  pileLabel,

  canTake,
  canMove,
  move,
  draw: deal,
  drawRefusal: dealRefusal,
  // Finished suits leave the table by themselves; there is nothing to send anywhere.
  sendToFoundation: () => false,
  undo,
  isStuck,
  stockMarker: () => null,
  setElapsed,
  forceWin,

  computeLayout(width, height, /** @type {SpiderState} */ state) {
    const layout = computeLayout(width, height, columnProfile(state), LAYOUT)
    // Won, the table is clear and the finished suits move up into a row over the middle eight
    // columns. Down on the bottom edge there would be nowhere for the win cascade to fall.
    if (state.status === 'won') {
      FOUNDATION_IDS.forEach((id, index) => {
        layout.piles[id] = { ...layout.piles[TABLEAU_IDS[index + 1]] }
      })
    }
    return layout
  },
  navigation: {
    getPile,
    topRow: ['stock'],
    columns: TABLEAU_IDS,
    columnOf: { stock: 9 },
    rowBelow: true,
  },
  cardOffsets(layout, pileId, pile) {
    if (pileId !== 'stock') return cardOffsets(layout, pileId, pile, 1)
    // One stack per deal left, fanned out to the left of the next one to be dealt, so the
    // player can count how many remain. The pile's own place is the stack dealt next.
    const deals = Math.ceil(pile.length / DEAL_SIZE)
    return pile.map((_, index) => ({
      x: -(deals - 1 - Math.floor(index / DEAL_SIZE)) * ROW_FAN * layout.cardW,
      y: 0,
    }))
  },

  cascadeCards(/** @type {SpiderState} */ state) {
    const cards = []
    // Kings first, then queens -- one from each finished suit in turn.
    for (let depth = 12; depth >= 0; depth--) {
      for (const pile of state.foundations) {
        if (pile[depth]) cards.push(pile[depth])
      }
    }
    return cards
  },

  // The finished suits launch from the middle of the board, not its right-hand edge, so the
  // cards go either way at even odds.
  cascadeRightChance: 0.5,

  // The score lives in the panel on the board, as it did in Windows.
  scoreText: () => null,
  panel: (/** @type {SpiderState} */ state) => [
    ['Score:', String(state.score)],
    ['Moves:', String(state.moves)],
  ],
  winMessage: (/** @type {SpiderState} */ state) => `You win with ${state.score} points. Deal again?`,
  bestScore: (/** @type {SpiderState} */ state) => state.score,

  options: {
    build: (settings, common) => [
      fieldset(
        'Difficulty',
        SUIT_COUNTS.map((count) =>
          field(
            'radio',
            'suits',
            { 1: 'One suit (easy)', 2: 'Two suits (medium)', 4: 'Four suits (hard)' }[count],
            suitCount(settings.spiderSuits) === count,
            String(count),
          ),
        ),
      ),
      fieldset('Options', common),
    ],
    read: ({ radio }, settings) => ({
      spiderSuits: suitCount(Number(radio('suits') ?? settings.spiderSuits)),
    }),
  },
}
