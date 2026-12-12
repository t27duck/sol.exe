/**
 * Klondike, the game Windows called plain "Solitaire". The rules live in `src/engine/`; this
 * is the glue that presents them to the app as a {@link Variant}.
 */
import {
  FOUNDATION_IDS,
  TABLEAU_IDS,
  autoFinishStep,
  canAutoFinish,
  canMove,
  canRecycle,
  canTake,
  createGame,
  displayScore,
  draw,
  forceWin,
  getPile,
  isStuck,
  move,
  pileKind,
  sendToFoundation,
  setElapsed,
  undo,
} from '../engine/game.js'
import { deserializeGame, serializeGame } from '../engine/serialize.js'
import { cardOffsets, columnProfile, computeLayout } from '../ui/layout.js'
import { KLONDIKE_NAVIGATION } from '../ui/cursor.js'
import { field, fieldset } from '../ui/dialogs.js'

/** @typedef {import('./variant.js').Variant} Variant */
/** @typedef {import('../engine/game.js').GameState} GameState */

/** Empty-pile labels, so a screen reader hears more than "blank". */
const PILE_LABELS = {
  stock: 'Stock',
  waste: 'Waste',
  f0: 'Foundation 1',
  f1: 'Foundation 2',
  f2: 'Foundation 3',
  f3: 'Foundation 4',
}

/** @param {string} pileId */
export function pileLabel(pileId) {
  return PILE_LABELS[pileId] ?? `Column ${Number(pileId.slice(1)) + 1}`
}

/** @type {Variant} */
export const klondike = {
  id: 'klondike',
  name: 'Klondike',
  title: 'Solitaire',
  blurb: 'Klondike solitaire, the way Windows played it.',

  deal: (settings, gameNumber) =>
    createGame({
      gameNumber,
      drawCount: /** @type {1|3} */ (settings.drawCount),
      scoring: settings.scoring,
      timed: settings.timed,
    }),
  dealSettings: ['drawCount', 'scoring', 'timed'],
  rulesOf: (/** @type {GameState} */ state) => ({
    drawCount: state.drawCount,
    scoring: state.scoring,
    timed: state.timed,
  }),
  serialize: serializeGame,
  deserialize: deserializeGame,

  allCards: (/** @type {GameState} */ state) => [
    ...state.stock,
    ...state.waste,
    ...state.foundations.flat(),
    ...state.tableau.flat(),
  ],
  pileIds: ['stock', 'waste', ...FOUNDATION_IDS, ...TABLEAU_IDS],
  dropTargetIds: [...FOUNDATION_IDS, ...TABLEAU_IDS],
  getPile,
  pileKind,
  pileLabel,

  canTake,
  canMove,
  move,
  draw,
  sendToFoundation,
  undo,
  isStuck,
  stockMarker(/** @type {GameState} */ state) {
    if (canRecycle(state)) return 'recyclable'
    return state.stock.length === 0 && state.waste.length > 0 ? 'dead' : null
  },
  setElapsed,
  forceWin,
  canAutoFinish,
  autoFinishStep,

  computeLayout: (width, height, state) => computeLayout(width, height, columnProfile(state)),
  navigation: KLONDIKE_NAVIGATION,
  cardOffsets: (layout, pileId, pile, /** @type {GameState} */ state) =>
    cardOffsets(layout, pileId, pile, state.drawCount),

  cascadeCards(/** @type {GameState} */ state) {
    const cards = []
    // Kings first, then queens, and so on -- taking one from each foundation in turn.
    for (let depth = 12; depth >= 0; depth--) {
      for (const pile of state.foundations) {
        if (pile[depth]) cards.push(pile[depth])
      }
    }
    return cards
  },

  scoreText(/** @type {GameState} */ state, settings, stats) {
    if (state.scoring === 'none') return null
    if (state.scoring !== 'vegas') return `Score: ${displayScore(state)}`
    const carried = settings.keepScore ? stats.vegasTotal : 0
    return `Score: $${displayScore(state, carried)}`
  },
  winMessage: (/** @type {GameState} */ state) =>
    state.scoring === 'vegas'
      ? `You win! Final score $${state.score}. Deal again?`
      : `You win with ${state.score} points. Deal again?`,
  bestScore: (/** @type {GameState} */ state) => (state.scoring === 'standard' ? state.score : null),
  settle(/** @type {GameState} */ state, settings, stats) {
    if (state.scoring !== 'vegas' || !settings.keepScore) return false
    stats.vegasTotal += state.score
    return true
  },

  options: {
    build: (settings, common) => [
      fieldset('Draw', [
        field('radio', 'draw', 'Draw one', settings.drawCount === 1, '1'),
        field('radio', 'draw', 'Draw three', settings.drawCount === 3, '3'),
      ]),
      fieldset('Scoring', [
        field('radio', 'scoring', 'Standard', settings.scoring === 'standard', 'standard'),
        field('radio', 'scoring', 'Vegas', settings.scoring === 'vegas', 'vegas'),
        field('radio', 'scoring', 'None', settings.scoring === 'none', 'none'),
      ]),
      fieldset('Options', [
        ...common,
        field('checkbox', 'autoFinish', 'Auto-finish', settings.autoFinish),
        field('checkbox', 'keepScore', 'Keep score (Vegas)', settings.keepScore),
      ]),
    ],
    read: ({ radio, checkbox }, settings) => ({
      drawCount: radio('draw') === '3' ? 3 : 1,
      scoring: /** @type {import('../engine/scoring.js').ScoringMode} */ (radio('scoring') ?? settings.scoring),
      autoFinish: checkbox('autoFinish'),
      keepScore: checkbox('keepScore'),
    }),
  },
}
