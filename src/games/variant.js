/**
 * What a solitaire game has to tell the rest of the app.
 *
 * The UI never imports a game's rules directly. It holds a `Variant` and asks it everything:
 * which piles there are and where they go, what may be picked up and where it may land, how a
 * game is saved, how it is scored and how it ends. Adding a game is writing one of these.
 *
 * Pile ids follow one convention across every game, because the board, the drag code and the
 * layout read meaning from them: `stock`, `waste`, `f<n>` for foundations and `t<n>` for
 * tableau columns.
 */

/** @typedef {import('../engine/deck.js').Card} Card */
/** @typedef {import('../state/storage.js').Settings} Settings */
/** @typedef {import('../state/storage.js').Stats} Stats */
/** @typedef {import('../ui/layout.js').Layout} Layout */
/** @typedef {import('../ui/layout.js').LayoutSpec} LayoutSpec */
/** @typedef {import('../ui/cursor.js').Navigation} Navigation */
/** @typedef {'stock'|'waste'|'foundation'|'tableau'} PileKind */

/**
 * The fields every game's state carries, whatever else it holds. The app reads these directly.
 * @typedef {object} BaseState
 * @property {number} gameNumber
 * @property {boolean} timed
 * @property {number} score
 * @property {number} elapsed seconds of play
 * @property {number} moves
 * @property {unknown[]} history
 * @property {'playing'|'won'} status
 * @property {boolean} started whether the player has made their first move
 */

/**
 * The option controls a game adds to the Options dialog, and how to read them back.
 * @typedef {object} OptionsForm
 * @property {(settings: Settings, common: HTMLElement[]) => HTMLElement[]} build the fieldsets,
 *   given the controls every game shares so the game can decide where they go
 * @property {(read: { radio: (name: string) => string|undefined, checkbox: (name: string) => boolean }, settings: Settings) => Partial<Settings>} read
 */

/**
 * @typedef {object} Variant
 * @property {string} id stable, and used in storage keys
 * @property {string} name what the game menu calls it
 * @property {string} title the window title while it is being played
 * @property {string} blurb one line for the About box
 *
 * @property {(settings: Settings, gameNumber: number) => any} deal
 * @property {(keyof Settings)[]} dealSettings settings baked into a deal; changing one needs a new game
 * @property {(state: any) => Partial<Settings>} rulesOf the settings a game in progress was dealt with
 * @property {(state: any) => unknown} serialize
 * @property {(raw: unknown) => any|null} deserialize `null` for a snapshot it cannot trust
 *
 * @property {(state: any) => Card[]} allCards every card in play, for the board to build
 * @property {string[]} pileIds render order, which is stacking order
 * @property {string[]} dropTargetIds piles a dragged card may land on
 * @property {(state: any, pileId: string) => Card[]} getPile
 * @property {(pileId: string) => PileKind} pileKind
 * @property {(pileId: string) => string} pileLabel what a pile is called out loud
 *
 * @property {(state: any, fromId: string, count: number) => boolean} canTake
 * @property {(state: any, fromId: string, toId: string, count: number) => boolean} canMove
 * @property {(state: any, fromId: string, toId: string, count: number) => boolean} move
 * @property {(state: any) => boolean} draw what clicking the stock does
 * @property {(state: any) => string|null} [drawRefusal] why the stock cannot be used right now,
 *   for the status bar when a click on it does nothing
 * @property {(state: any, fromId: string) => boolean} sendToFoundation the double-click shortcut
 * @property {(state: any, pileId: string) => boolean} [tapPlay] plays a card the moment it is
 *   tapped, clicked or chosen from the keyboard, for cards with only one place to go; returns
 *   whether it did
 * @property {(state: any) => boolean} undo
 * @property {(state: any) => boolean} isStuck
 * @property {(state: any) => 'recyclable'|'dead'|null} stockMarker the mark on an empty stock
 * @property {(state: any, seconds: number) => void} setElapsed
 * @property {(state: any) => void} forceWin the Konami code's payoff
 * @property {(state: any) => boolean} [canAutoFinish]
 * @property {(state: any, context: { idle: number }) => boolean} [autoFinishStep]
 *
 * @property {(width: number, height: number, state: any) => Layout} computeLayout the board's
 *   geometry for the space available
 * @property {(state: any) => [string, string][]} [panel] label/value rows for a panel drawn on
 *   the board, where the layout puts one
 * @property {Navigation} navigation
 * @property {(layout: Layout, pileId: string, pile: Card[], state: any) => { x: number, y: number }[]} cardOffsets
 * @property {(state: any) => Card[]} cascadeCards the win cascade's cards, in launch order
 * @property {(state: any) => string[]|null} [stackOrder] card ids from the bottom of the
 *   stacking order up, when it should not simply follow the piles -- `null` to let it
 * @property {number} [cascadeRightChance] the odds, 0 to 1, that a cascading card heads right;
 *   most go left unless a game says otherwise
 *
 * @property {(state: any, settings: Settings, stats: Stats) => string|null} scoreText `null` hides the score
 * @property {(state: any) => string} winMessage
 * @property {(state: any) => number|null} bestScore the score a win puts up for "best", if any
 * @property {boolean} [lowScoreWins] the lower score is the better, as in Golf, so the statistics
 *   keep the lowest
 * @property {(state: any, settings: Settings, stats: Stats) => boolean} [settle] banks anything a
 *   finished game carries forward into the statistics; returns whether it changed them
 * @property {OptionsForm} options
 */

export {}
