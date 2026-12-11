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
import { cardOffsets } from '../ui/layout.js'
import { field, fieldset } from '../ui/dialogs.js'

/** @typedef {import('./variant.js').Variant} Variant */
/** @typedef {import('../engine/spider.js').SpiderState} SpiderState */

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

  layout: {
    columns: 10,
    tableauIds: TABLEAU_IDS,
    // The stock over the first column, the eight finished suits over the last eight.
    topRow: { stock: 0, ...Object.fromEntries(FOUNDATION_IDS.map((id, index) => [id, index + 2])) },
    // Spider's columns run long: a dozen face-down cards' worth of deal plus a full suit.
    reserveSteps: 15,
  },
  navigation: {
    getPile,
    topRow: ['stock'],
    columns: TABLEAU_IDS,
    columnOf: { stock: 0 },
  },
  cardOffsets: (layout, pileId, pile) => cardOffsets(layout, pileId, pile, 1),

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

  scoreText: (/** @type {SpiderState} */ state) => `Score: ${state.score}`,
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
