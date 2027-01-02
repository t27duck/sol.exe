/**
 * Wiring: the piece that owns the game, the settings and the DOM, and keeps the three in step.
 *
 * Anything that changes the game goes through `apply()`, which is the single place that saves,
 * re-renders and checks for a win -- so no code path can quietly forget one of the three.
 */
import { VARIANTS, variantFor } from '../games/index.js'
import { randomGameNumber, MAX_GAME_NUMBER } from '../engine/rng.js'
import {
  DEFAULT_SETTINGS,
  clearGame,
  clearStats,
  loadGame,
  loadSettings,
  loadStats,
  saveGame,
  saveSettings,
  saveStats,
} from '../state/storage.js'
import { CARD_BACKS, DECKS } from './assets.js'
import { createBoard } from './board.js'
import { createBossKey } from './boss.js'
import { createDragController } from './drag.js'
import { createKeyboardController } from './keyboard.js'
import { createAnnouncer } from './announce.js'
import { confirmDialog, field, showDialog, showMessage } from './dialogs.js'
import { createHelpWindow } from './help.js'
import { createMenuBar } from './menu.js'
import { createStatusBar, formatTime } from './statusbar.js'
import { canVibrate, createWakeLock, vibrate } from './touch.js'
import { createCascade } from './winanim.js'

/** @typedef {import('../games/variant.js').BaseState & Record<string, any>} GameState */
/** @typedef {import('../games/variant.js').Variant} Variant */

/** How fast the auto-finish plays the last cards home. */
const AUTO_FINISH_MS = 110

/** Typing this anywhere wins the game on the spot, for watching the cascade without playing. */
const KONAMI_CODE = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
]

export function createApp() {
  const elements = {
    board: /** @type {HTMLElement} */ (document.getElementById('board')),
    piles: /** @type {HTMLElement} */ (document.getElementById('piles')),
    cards: /** @type {HTMLElement} */ (document.getElementById('cards')),
    cascade: /** @type {HTMLCanvasElement} */ (document.getElementById('cascade')),
    menubar: /** @type {HTMLElement} */ (document.getElementById('menubar')),
    statusbar: /** @type {HTMLElement} */ (document.getElementById('statusbar')),
    score: /** @type {HTMLElement} */ (document.getElementById('status-score')),
    time: /** @type {HTMLElement} */ (document.getElementById('status-time')),
    game: /** @type {HTMLElement} */ (document.getElementById('status-game')),
    message: /** @type {HTMLElement} */ (document.getElementById('status-message')),
    announcer: /** @type {HTMLElement} */ (document.getElementById('announcer')),
    title: /** @type {HTMLElement} */ (document.querySelector('.titlebar__text')),
    undo: /** @type {HTMLButtonElement} */ (document.getElementById('tool-undo')),
    deal: /** @type {HTMLButtonElement} */ (document.getElementById('tool-deal')),
    minimise: /** @type {HTMLElement} */ (document.getElementById('minimise')),
  }

  let settings = loadSettings()
  /** @type {Variant} */
  let variant = variantFor(settings.game)
  let stats = loadStats(variant.id)

  const board = createBoard(elements)
  const status = createStatusBar({
    root: elements.statusbar,
    score: elements.score,
    time: elements.time,
    game: elements.game,
    message: elements.message,
  })
  const cascade = createCascade(elements.cascade, elements.board)
  const announce = createAnnouncer(elements.announcer)
  const wakeLock = createWakeLock()
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  /** @type {GameState} */
  let state = restoreOrDeal()
  /** Whether this game has already been counted in the statistics. */
  let recorded = state.status !== 'playing'
  /** Whether the end of the game has already been marked, so a later tap does not replay the cascade. */
  let celebrated = state.status !== 'playing'
  /** @type {number|null} */
  let clock = null
  /** @type {number|null} */
  let autoFinish = null
  /**
   * The position auto-finish should leave alone: the one it last gave up on, or the one the
   * player undid back to. Without it, `apply()` would restart the auto-finish the moment it
   * stopped, cycling the stock forever on a game it cannot finish and replaying any move the
   * player tried to take back.
   * @type {string|null}
   */
  let autoFinishHeld = null
  /** The other players' next move, in a game that has any. @type {number|null} */
  let turnTimer = null
  /** A one-off word for the status bar, such as why the stock would not deal. */
  let notice = ''
  /** The move count at the last `apply()`, to tell whether the player has made one since. */
  let movesSeen = 0

  /**
   * Picks up where the player left off in the current game, or deals a fresh one with the
   * current settings.
   * @returns {GameState}
   */
  function restoreOrDeal() {
    const saved = variant.deserialize(loadGame(variant.id))
    if (saved) {
      // The saved game's own rules win: changing them mid-game would rewrite history.
      settings = { ...settings, ...variant.rulesOf(saved) }
      return saved
    }
    return variant.deal(settings, randomGameNumber())
  }

  function save() {
    saveGame(variant.id, variant.serialize(state))
  }

  function updateStatus() {
    status.update({
      score: variant.scoreText(state, settings, stats),
      elapsed: state.timed ? state.elapsed : null,
      gameNumber: state.gameNumber,
      prompts: Boolean(variant.turns),
    })
    elements.undo.disabled = state.history.length === 0
    // Never any use against other players, as it would show the player their cards.
    elements.undo.hidden = Boolean(variant.turns)
  }

  /** Dresses the window for the game being played. */
  function applyTitle() {
    elements.title.textContent = variant.title
    document.title = variant.title
  }

  // --- rendering -------------------------------------------------------------------------

  /**
   * @param {{ animate?: boolean }} [options] a re-layout is not a move, so it should not
   *   animate the cards into place
   */
  function render(options = {}) {
    const bounds = elements.board.getBoundingClientRect()
    if (bounds.width === 0 || bounds.height === 0) return

    const instant = options.animate === false
    if (instant) elements.board.classList.add('board--instant')

    board.setup(variant, state)
    const layout = variant.computeLayout(bounds.width, bounds.height, state)
    board.render(state, layout)
    markPlayable()
    updateStatus()
    keys?.sync()

    if (instant) {
      // Flush the new positions before transitions come back, or they animate after all.
      void elements.board.offsetWidth
      elements.board.classList.remove('board--instant')
    }
  }

  /**
   * Points the cursor at every card worth clicking: those that can be picked up, and -- while
   * something is held -- the cards it could be played onto, which may be ones that cannot be
   * picked up themselves, such as a Pyramid card behind the one selected.
   */
  function markPlayable() {
    const held = drag.selection
    board.markPlayable((cardId) => {
      const element = board.elementFor(cardId)
      const pileId = element?.dataset.pile
      // A board still holding the last game's cards, mid-switch, has piles this game lacks.
      if (!pileId || !variant.pileIds.includes(pileId)) return false
      if (variant.pileKind(pileId) === 'stock') return false
      const pile = variant.getPile(state, pileId)
      const index = Number(element?.dataset.index)
      if (variant.canTake(state, pileId, pile.length - index)) return true
      // A destination is its top card.
      if (!held || index !== pile.length - 1) return false
      return variant.canMove(state, held.from, pileId, held.cards.length)
    })
  }

  /** How the status bar says to deal again: by the key, or by the button a touch screen has. */
  const dealHint = () => (elements.deal.checkVisibility() ? 'tap New Game to deal again' : 'press F2 to deal again')

  /** The single funnel every game change passes through. */
  function apply() {
    stopTurn()
    movesSeen = state.moves
    save()
    render()
    updateClock()

    // Nothing may move, or put up a dialog, over the boss key's spreadsheet.
    if (boss.isOpen) {
      applyWhenBack = true
      return
    }

    if (state.status !== 'playing') {
      if (!celebrated) {
        celebrated = true
        finishGame()
      }
      return
    }

    if (
      autoFinishOn() &&
      variant.canAutoFinish?.(state) &&
      autoFinishHeld !== positionKey(state)
    ) {
      startAutoFinish()
    }
    else if (variant.isStuck(state)) status.setMessage(`No more moves — ${dealHint()}.`)
    else status.setMessage(notice || (variant.turns?.prompt(state) ?? ''))
    notice = ''
    scheduleTurn()
  }

  // --- other players ---------------------------------------------------------------------

  /** Sets the table going again, in a game with other players, if it is not the player's move. */
  function scheduleTurn() {
    const { turns } = variant
    if (!turns) return
    if (turns.sheetDue(state)) {
      finishRound()
      return
    }
    if (turns.choice?.(state)) {
      askChoice()
      return
    }
    const wait = turns.wait(state, settings)
    if (wait === null) return
    turnTimer = window.setTimeout(() => {
      turnTimer = null
      const news = turns.step(state)
      if (news) announce(news)
      apply()
    }, wait)
  }

  function stopTurn() {
    if (turnTimer !== null) window.clearTimeout(turnTimer)
    turnTimer = null
  }

  /** Whether the score sheet is up, so nothing puts up a second one behind it. */
  let sheetOpen = false

  async function openScoreSheet() {
    const sheet = variant.turns?.sheet(state)
    if (!sheet || sheetOpen) return
    sheetOpen = true

    const body = document.createElement('div')
    if (sheet.note) {
      const note = document.createElement('p')
      note.className = 'sheet__note'
      note.textContent = sheet.note
      body.append(note)
    }
    const table = document.createElement('table')
    table.className = 'sheet'
    /** @param {string} title @param {(string|number)[]} cells @param {'td'|'th'} [tag] */
    const addRow = (title, cells, tag = 'td') => {
      const row = table.insertRow()
      const head = document.createElement('th')
      head.scope = 'row'
      head.textContent = title
      row.append(head)
      for (const text of cells) {
        const cell = document.createElement(tag)
        if (tag === 'th') /** @type {HTMLTableCellElement} */ (cell).scope = 'col'
        cell.textContent = String(text)
        row.append(cell)
      }
      return row
    }
    addRow('Hand', sheet.players, 'th')
    sheet.rounds.forEach((points, index) => addRow(String(index + 1), points))
    const total = addRow('Total', sheet.totals)
    total.className = 'sheet__total'
    const leading = sheet.highestLeads ? Math.max(...sheet.totals) : Math.min(...sheet.totals)
    sheet.totals.forEach((score, index) => {
      total.cells[index + 1].classList.toggle('sheet__leader', score === leading)
    })
    const scroller = document.createElement('div')
    scroller.className = 'sheet__scroller'
    scroller.append(table)
    body.append(scroller)

    const shown = showDialog({ title: 'Score Sheet', body })
    // A long game's latest hands are the ones worth seeing.
    scroller.scrollTop = scroller.scrollHeight
    await shown
    sheetOpen = false
  }

  /** Shows the scores at the end of a round, then carries on with the game. */
  async function finishRound() {
    // Already being looked at: whoever opened it will come back here.
    if (sheetOpen) return
    const played = state
    await openScoreSheet()
    // The player may have dealt again or changed games from behind the dialog.
    if (state !== played || !variant.turns?.sheetDue(state)) return
    variant.turns.closeSheet(state)
    apply()
  }

  /** Whether the player is being asked something, so nothing asks it again behind the dialog. */
  let choiceOpen = false

  /** Puts a question the game cannot go on without, then carries on with the answer. */
  async function askChoice() {
    const choice = variant.turns?.choice?.(state)
    if (!choice || choiceOpen) return
    choiceOpen = true
    const asked = state

    const body = document.createElement('div')
    const message = document.createElement('p')
    message.className = 'choice__message'
    message.textContent = choice.message
    const options = document.createElement('div')
    options.className = 'choice'
    for (const { value, label, note } of choice.options) {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'button choice__option'
      const name = document.createElement('span')
      name.textContent = label
      const detail = document.createElement('small')
      detail.textContent = note
      button.append(name, ' ', detail)
      button.addEventListener('click', () => button.closest('dialog')?.close(value))
      options.append(button)
    }
    body.append(message, options)

    const answer = await showDialog({
      title: choice.title,
      body,
      buttons: [{ value: 'cancel', label: choice.cancel }],
    })
    choiceOpen = false
    // The player may have dealt again from behind the dialog.
    if (state !== asked || !variant.turns?.choice?.(state)) return
    variant.turns.choose?.(state, answer === 'cancel' ? null : answer)
    apply()
  }

  /** The player asking for the scores. The table waits while they look. */
  async function showScores() {
    if (!variant.turns || sheetOpen) return
    stopTurn()
    await openScoreSheet()
    apply()
  }

  // --- the clock -------------------------------------------------------------------------

  /**
   * The clock only runs while the game can be seen. Desktop browsers keep timers going in a
   * background tab and mobile ones freeze them, so without this, time spent away would count
   * against the player on one and not the other.
   */
  function updateClock() {
    keepAwake()
    const shouldRun = state.started && state.status === 'playing' && !document.hidden && !boss.isOpen
    if (shouldRun && clock === null) {
      clock = window.setInterval(() => {
        variant.setElapsed(state, state.elapsed + 1)
        updateStatus()
        save()
      }, 1000)
    } else if (!shouldRun && clock !== null) {
      window.clearInterval(clock)
      clock = null
    }
  }

  /** Every move comes through here, and so does every touch of the board. */
  function keepAwake() {
    wakeLock.update(state.started && state.status === 'playing' && !document.hidden && !boss.isOpen)
  }

  // --- game lifecycle --------------------------------------------------------------------

  /**
   * Counts a finished game exactly once.
   * @param {boolean} won
   */
  function recordResult(won) {
    if (recorded || !state.started) return
    recorded = true

    stats.played++
    if (won) {
      stats.won++
      stats.streak++
      stats.bestStreak = Math.max(stats.bestStreak, stats.streak)
      if (state.timed && (stats.bestTime === 0 || state.elapsed < stats.bestTime)) {
        stats.bestTime = state.elapsed
      }
    } else {
      stats.streak = 0
    }
    const best = variant.bestScore?.(state) ?? null
    if (best !== null) {
      if (!variant.lowScoreWins) stats.bestScore = Math.max(stats.bestScore, best)
      // Every game of a low-scoring variant has a score, so its first sets the record outright.
      else stats.bestScore = stats.played === 1 ? best : Math.min(stats.bestScore, best)
    }
    saveStats(stats, variant.id)
  }

  async function finishGame() {
    const didWin = state.status === 'won'
    recordResult(didWin)
    stopAutoFinish()
    updateClock()
    status.setMessage(didWin ? 'You win!' : `Game over — ${dealHint()}.`)

    const finished = state
    if (didWin) await playCascade()
    // The game may have moved on while the cards settled: undone, redealt, or switched away from.
    if (state !== finished || state.status === 'playing') return

    const message = didWin ? variant.winMessage(state) : (variant.lossMessage?.(state) ?? 'Deal again?')
    const again = await confirmDialog(variant.title, message, 'Deal')
    if (again) newGame()
  }

  /** @returns {Promise<void>} resolves when the cascade has run its course */
  async function playCascade() {
    // Cards flying and bouncing across the whole board is exactly the motion this setting asks
    // to be spared; the cards stay on their foundations and the deal-again dialog comes up.
    if (!board.layout || reducedMotion.matches) return

    // Let the winning move land first -- and in Spider, the finished suits rise into place --
    // or the cascade would snatch the cards from mid-air.
    await Promise.allSettled(
      elements.cards.getAnimations({ subtree: true }).map((animation) => animation.finished),
    )
    // Waiting gave the player time to deal again or take the move back.
    const layout = board.layout
    if (!layout || state.status !== 'won' || cascade.running) return

    /** @type {{ image: HTMLImageElement, x: number, y: number }[]} */
    const cards = []
    for (const card of variant.cascadeCards(state)) {
      const element = board.elementFor(card.id)
      const image = element?.querySelector('img')
      if (!element || !image) continue
      cards.push({
        image: /** @type {HTMLImageElement} */ (image),
        x: Number.parseFloat(element.style.getPropertyValue('--x')),
        y: Number.parseFloat(element.style.getPropertyValue('--y')),
      })
    }

    return new Promise((resolve) =>
      cascade.start(cards, layout, () => resolve(undefined), {
        rightChance: variant.cascadeRightChance,
      }),
    )
  }

  /**
   * Identifies a position by what is on the table. The stock and waste are left out on purpose:
   * auto-finish has already turned through every card in them, so only a move on the table can
   * give it something new to play.
   * @param {GameState} game
   */
  function positionKey(game) {
    return variant.pileIds
      .filter((id) => variant.pileKind(id) !== 'stock' && variant.pileKind(id) !== 'waste')
      .map((id) =>
        variant
          .getPile(game, id)
          .map((card) => (card.faceUp ? card.id : `-${card.id}`))
          .join(','),
      )
      .join('|')
  }

  const autoFinishOn = () => settings[variant.autoFinishSetting ?? 'autoFinish']

  function startAutoFinish() {
    if (autoFinish !== null) return
    announce(variant.autoFinishMessage ?? 'Playing out the remaining cards')
    const context = { idle: 0 }
    autoFinish = window.setInterval(() => {
      // Wait for a card in the player's hand: playing it, or one near it, would pull the pile
      // out from under them.
      if (drag.holding || boss.isOpen) return
      if (!variant.autoFinishStep?.(state, context)) {
        stopAutoFinish()
        autoFinishHeld = positionKey(state)
        apply()
        return
      }
      save()
      render()
    }, AUTO_FINISH_MS)
  }

  function stopAutoFinish() {
    if (autoFinish === null) return
    window.clearInterval(autoFinish)
    autoFinish = null
  }

  /** @param {number} [gameNumber] */
  function newGame(gameNumber) {
    endGame()
    deal(gameNumber)
  }

  /**
   * The New Game button. It sits under the player's thumb, where the menu's Deal and F2 take some
   * finding, so it asks before throwing away a game that is still going.
   */
  async function askNewGame() {
    const leaving = state
    if (state.started && state.status === 'playing' && !variant.isStuck(state)) {
      const confirmed = await confirmDialog(
        'New Game',
        'Deal a new game? The game in progress will count as a loss.',
        'Deal',
      )
      if (!confirmed || state !== leaving) return
    }
    newGame()
  }

  /**
   * Settles the game being left: counts it in the statistics and banks a Vegas score. Judged by
   * the game's own rules, not the current settings -- changing the options ends the game in
   * progress, and it must not be scored as though it had been played under the new ones.
   */
  function endGame() {
    stopTurn()
    stopAutoFinish()
    cascade.stop()

    if (state.started) {
      recordResult(state.status === 'won')
      if (variant.settle?.(state, settings, stats)) saveStats(stats, variant.id)
    }
  }

  /**
   * Deals a fresh game with the current settings. Call {@link endGame} first, or the game being
   * replaced goes uncounted.
   * @param {number} [gameNumber]
   */
  function deal(gameNumber) {
    recorded = false
    celebrated = false
    autoFinishHeld = null
    state = variant.deal(settings, gameNumber ?? randomGameNumber())
    drag.clearSelection()
    keys?.reset()
    clearGame(variant.id)
    apply()
  }

  /**
   * Puts the current game away and picks up the chosen one where it was left. Nothing is lost
   * or counted: each game keeps its own save, so switching back resumes the hand.
   * @param {string} id
   */
  function switchGame(id) {
    if (id === variant.id) return
    stopTurn()
    stopAutoFinish()
    cascade.stop()
    // Put down anything held while the cards still belong to the game they came from.
    drag.clearSelection()
    save()

    variant = variantFor(id)
    settings = { ...settings, game: variant.id }
    stats = loadStats(variant.id)
    state = restoreOrDeal()
    saveSettings(settings)
    recorded = state.status !== 'playing'
    celebrated = state.status !== 'playing'
    autoFinishHeld = null
    applyTitle()
    help.refresh()
    // The new game's piles go straight to where they belong, rather than flying in from the old.
    render({ animate: false })
    keys?.reset()
    apply()
  }

  // --- player actions --------------------------------------------------------------------

  const drag = createDragController({
    boardElement: elements.board,
    board,
    getState: () => state,
    getVariant: () => variant,
    getSettings: () => settings,
    onMove: (from, to, count) => variant.move(state, from, to, count),
    onDraw: () => {
      if (cascade.running) return
      if (!variant.draw(state)) notice = variant.drawRefusal?.(state) ?? ''
    },
    onSendToFoundation: (pileId) => variant.sendToFoundation(state, pileId),
    onChange: () => {
      if (settings.vibrate && state.moves !== movesSeen) vibrate('landed')
      apply()
    },
    onSelect: markPlayable,
    onRefuse: (reason) => status.setMessage(reason),
    onReject: () => {
      if (settings.vibrate) vibrate('refused')
    },
    isBlocked: () => cascade.running,
  })

  /** Assigned once the menu bar exists, which it needs to know about. */
  /** @type {ReturnType<typeof createKeyboardController>|undefined} */
  let keys

  function undoMove() {
    if (cascade.running) return
    stopAutoFinish()
    if (!variant.undo(state)) return
    announce('Move undone')
    // Taking a winning move back puts the game back in play, cascade and all.
    if (state.status === 'playing') celebrated = false
    // Let the player stay where they undid to; their next move hands control back.
    autoFinishHeld = positionKey(state)
    apply()
  }

  /** The Konami code's payoff: skip straight to the win, scored as a fresh, uncounted game. */
  function cheatWin() {
    stopTurn()
    stopAutoFinish()
    cascade.stop()
    drag.clearSelection()
    variant.forceWin(state)
    // The game is left unstarted, which keeps it out of the statistics and the Vegas balance;
    // marking it recorded makes sure of it.
    recorded = true
    celebrated = false
    autoFinishHeld = null
    apply()
  }

  // --- dialogs ---------------------------------------------------------------------------

  async function openOptions() {
    const body = document.createElement('form')

    // The controls every game has; each game decides where among its own they go.
    const common = [
      field('checkbox', 'timed', 'Timed game', settings.timed),
      field('checkbox', 'statusBar', 'Status bar', settings.statusBar),
      field('checkbox', 'outlineDragging', 'Outline dragging', settings.outlineDragging),
      field('checkbox', 'largePrint', 'Large print on small cards', settings.largePrint),
      ...(canVibrate() ? [field('checkbox', 'vibrate', 'Vibrate', settings.vibrate)] : []),
    ]
    body.append(...variant.options.build(settings, common))

    const answer = await showDialog({
      title: 'Options',
      body,
      buttons: [
        { value: 'ok', label: 'OK', primary: true },
        { value: 'cancel', label: 'Cancel' },
      ],
    })
    if (answer !== 'ok') return

    /** @param {string} name */
    const radio = (name) =>
      /** @type {HTMLInputElement} */ (body.querySelector(`input[name="${name}"]:checked`))?.value
    /** @param {string} name */
    const checkbox = (name) =>
      /** @type {HTMLInputElement} */ (body.querySelector(`input[name="${name}"]`))?.checked ?? false

    /** @type {import('../state/storage.js').Settings} */
    const next = {
      ...settings,
      timed: checkbox('timed'),
      statusBar: checkbox('statusBar'),
      outlineDragging: checkbox('outlineDragging'),
      largePrint: checkbox('largePrint'),
      // Only offered where there is something to vibrate.
      vibrate: canVibrate() ? checkbox('vibrate') : settings.vibrate,
      ...variant.options.read({ radio, checkbox }, settings),
    }

    // Some settings are baked into a deal, so changing them needs a new one.
    const needsDeal = variant.dealSettings.some((key) => next[key] !== settings[key])

    if (needsDeal && state.started && state.status === 'playing') {
      const confirmed = await confirmDialog(
        'Options',
        'Changing these options will start a new game. The game in progress will count as a loss.',
        'Start new game',
      )
      if (!confirmed) return
    }

    // Settle the old game under the settings it was played with before they change.
    if (needsDeal) endGame()

    settings = next
    saveSettings(settings)
    // apply() only ever starts an auto-finish, so one already playing has to be stopped here.
    if (!autoFinishOn()) stopAutoFinish()
    status.setVisible(settings.statusBar)
    board.applySettings(settings)

    if (needsDeal) deal()
    else apply()
  }

  async function openDeck() {
    const body = document.createElement('div')
    body.className = 'decks'
    let chosen = settings.cardBack

    for (const deck of DECKS) {
      const option = document.createElement('button')
      option.type = 'button'
      option.className = 'decks__option'
      option.setAttribute('role', 'radio')
      option.setAttribute('aria-checked', String(deck.slug === chosen))
      option.title = deck.name

      const preview = document.createElement('img')
      preview.src = CARD_BACKS[deck.slug]
      preview.alt = deck.name
      option.append(preview)

      option.addEventListener('click', () => {
        chosen = deck.slug
        for (const sibling of body.children) {
          sibling.setAttribute('aria-checked', String(sibling === option))
        }
      })
      body.append(option)
    }

    const answer = await showDialog({
      title: 'Select Card Back',
      body,
      buttons: [
        { value: 'ok', label: 'OK', primary: true },
        { value: 'cancel', label: 'Cancel' },
      ],
    })
    if (answer !== 'ok') return

    settings = { ...settings, cardBack: chosen }
    saveSettings(settings)
    board.applySettings(settings)
  }

  async function openStatistics() {
    const body = document.createElement('div')
    const percent = stats.played === 0 ? 0 : Math.round((stats.won / stats.played) * 100)

    const rows = [
      ['Games played', String(stats.played)],
      ['Games won', String(stats.won)],
      ['Win rate', `${percent}%`],
      ['Current streak', String(stats.streak)],
      ['Best streak', String(stats.bestStreak)],
      ['Best time', stats.bestTime ? formatTime(stats.bestTime) : '—'],
      // Only what the game keeps: FreeCell has no score, and only Klondike a balance.
      ...(variant.bestScore
        ? [['Best score', variant.lowScoreWins && stats.played === 0 ? '—' : String(stats.bestScore)]]
        : []),
      ...(variant.settle ? [['Vegas balance', `$${stats.vegasTotal}`]] : []),
    ]

    const table = document.createElement('table')
    table.className = 'stats'
    for (const [label, value] of rows) {
      const row = table.insertRow()
      const heading = document.createElement('th')
      heading.scope = 'row'
      heading.textContent = label
      const cell = row.insertCell()
      cell.textContent = value
      row.prepend(heading)
    }
    body.append(table)

    const answer = await showDialog({
      title: 'Statistics',
      body,
      buttons: [
        { value: 'ok', label: 'OK', primary: true },
        { value: 'reset', label: 'Reset' },
      ],
    })

    if (answer === 'reset') {
      const confirmed = await confirmDialog('Statistics', 'Clear all statistics?', 'Reset')
      if (!confirmed) return
      clearStats(variant.id)
      stats = loadStats(variant.id)
      render()
    }
  }

  async function openSelectGame() {
    const body = document.createElement('div')
    const label = document.createElement('label')
    label.textContent = `Game number (1 to ${MAX_GAME_NUMBER}):`
    label.htmlFor = 'game-number'

    const input = document.createElement('input')
    input.id = 'game-number'
    input.type = 'number'
    input.min = '1'
    input.max = String(MAX_GAME_NUMBER)
    input.value = String(state.gameNumber)
    input.style.width = '100%'
    input.style.marginTop = '6px'

    body.append(label, input)

    const answer = await showDialog({
      title: 'Select Game',
      body,
      buttons: [
        { value: 'ok', label: 'OK', primary: true },
        { value: 'cancel', label: 'Cancel' },
      ],
    })
    if (answer !== 'ok') return

    const chosen = Math.trunc(Number(input.value))
    if (!Number.isFinite(chosen) || chosen < 1 || chosen > MAX_GAME_NUMBER) {
      await showMessage('Select Game', `Please enter a number from 1 to ${MAX_GAME_NUMBER}.`)
      return
    }
    newGame(chosen)
  }

  function openAbout() {
    const body = document.createElement('div')
    body.innerHTML =
      '<p style="margin-top:0"><strong>CARDS.DLL</strong><br><span data-blurb></span></p>' +
      '<p>Drag a card, or double-click and right-click to send it home. ' +
      'On a touch screen, tap a card and then tap where it should go.</p>' +
      '<p>Card faces are public-domain artwork. Card backs and the icon are the original ' +
      'pixel art, rebuilt as vectors.</p>'
    const blurb = body.querySelector('[data-blurb]')
    if (blurb) blurb.textContent = variant.blurb
    const number = document.createElement('p')
    number.textContent = `Game #${state.gameNumber}`
    body.append(number)
    return showDialog({ title: `About ${variant.title}`, body })
  }

  const help = createHelpWindow({
    host: /** @type {HTMLElement} */ (document.getElementById('dialogs')),
    getVariant: () => variant,
  })

  // --- the boss key ----------------------------------------------------------------------

  /** Whether the game has something to get on with once the boss has gone. */
  let applyWhenBack = false

  /**
   * The player's own numbers, as the spreadsheet words them.
   * @returns {[string, string][]}
   */
  function bossFigures() {
    const percent = stats.played === 0 ? 0 : Math.round((stats.won / stats.played) * 100)
    const score = variant.scoreText(state, settings, stats)?.replace(/^.*: /, '')
    return [
      ['Accounts opened', String(stats.played)],
      ['Accounts closed', String(stats.won)],
      ['Close rate', `${percent}%`],
      ['Consecutive closes', String(stats.streak)],
      ['Net position', score ?? String(state.score ?? 0)],
      ['Time on account', formatTime(state.elapsed)],
      ['Account no.', String(state.gameNumber)],
    ]
  }

  const boss = createBossKey({
    getFigures: bossFigures,
    onOpen: () => {
      menus.close()
      // Only a turn that was under way is owed: one held up by the score sheet still is.
      applyWhenBack = turnTimer !== null
      stopTurn()
      cascade.setPaused(true)
      updateClock()
    },
    onClose: () => {
      cascade.setPaused(false)
      updateClock()
      if (applyWhenBack) apply()
    },
  })

  // Left without focus when clicked, so the arrow keys still work the board afterwards.
  elements.minimise.addEventListener('mousedown', (event) => event.preventDefault())
  elements.minimise.addEventListener('click', boss.open)

  // The buttons a touch screen has under the board. They leave focus alone, as Minimise does.
  for (const button of [elements.undo, elements.deal]) {
    button.addEventListener('mousedown', (event) => event.preventDefault())
  }
  elements.undo.addEventListener('click', undoMove)
  elements.deal.addEventListener('click', askNewGame)

  // --- menus and keys --------------------------------------------------------------------

  const menus = createMenuBar(elements.menubar, [
    {
      id: 'game',
      label: 'Game',
      items: () => [
        { label: 'Deal', shortcut: 'F2', action: () => newGame() },
        { label: 'Undo', shortcut: 'Ctrl+Z', action: undoMove, disabled: state.history.length === 0 },
        { separator: true },
        { label: 'Select Game…', action: openSelectGame },
        { label: 'Deck…', action: openDeck },
        { label: 'Options…', action: openOptions },
        { separator: true },
        ...(variant.turns ? [{ label: 'Score Sheet…', shortcut: 'F9', action: showScores }] : []),
        { label: 'Statistics…', action: openStatistics },
        { separator: true },
        { label: 'Boss Key', shortcut: 'F4', action: boss.open },
      ],
    },
    {
      id: 'play',
      label: 'Play',
      items: () =>
        VARIANTS.map((game) => ({
          label: game.name,
          checked: game.id === variant.id,
          action: () => switchGame(game.id),
        })),
    },
    {
      id: 'help',
      label: 'Help',
      items: () => [
        { label: 'Contents', shortcut: 'F1', action: () => help.open() },
        { label: 'How to Play', action: () => help.open('playing') },
        { label: 'Keyboard', action: () => help.open('keyboard') },
        { separator: true },
        { label: `About ${variant.title}…`, action: openAbout },
      ],
    },
  ])

  keys = createKeyboardController({
    boardElement: elements.board,
    announce,
    board,
    drag,
    getState: () => state,
    getVariant: () => variant,
    isBlocked: () => cascade.running || menus.isOpen,
  })

  /** @type {string[]} the most recent keys, as long as the Konami code */
  const recentKeys = []

  document.addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLInputElement) return

    recentKeys.push(event.key.length === 1 ? event.key.toLowerCase() : event.key)
    if (recentKeys.length > KONAMI_CODE.length) recentKeys.shift()
    if (KONAMI_CODE.every((key, i) => recentKeys[i] === key)) {
      recentKeys.length = 0
      cheatWin()
      return
    }

    if (event.key === 'F1') {
      // Kept from the browser even when there is nothing to do, or its own help would open.
      event.preventDefault()
      menus.close()
      // A dialog makes everything behind it unusable, and Help would be behind it.
      if (!document.querySelector('dialog[open]')) help.open()
    } else if (event.key === 'F9' && variant.turns) {
      event.preventDefault()
      if (!document.querySelector('dialog[open]')) showScores()
    } else if (event.key === 'F2') {
      event.preventDefault()
      newGame()
    } else if (event.key === 'z' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      undoMove()
    } else if (event.key === 'Escape' && cascade.running) {
      // Stopping the cascade opens the deal-again dialog straight away; left uncancelled, this
      // same keypress would go on to dismiss it as the dialog's close request.
      event.preventDefault()
      cascade.stop()
    }
  })

  // Stop the cascade on any deliberate interaction, the way the original did.
  elements.board.addEventListener('pointerdown', () => {
    if (cascade.running) cascade.stop()
    keepAwake()
  })

  // --- start -----------------------------------------------------------------------------

  new ResizeObserver(() => {
    if (!drag.dragging && !cascade.running) render({ animate: false })
  }).observe(elements.board)

  // Leaving the page: iOS Safari often skips `beforeunload`, and a page that is hidden may be
  // thrown away without warning, so save at each of these chances.
  window.addEventListener('beforeunload', save)
  window.addEventListener('pagehide', save)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save()
    updateClock()
  })

  status.setVisible(settings.statusBar)
  board.applySettings(settings)
  applyTitle()
  apply()
  render({ animate: false })

  return {
    newGame,
    switchGame,
    get variant() {
      return variant
    },
    /** Re-reads the game and redraws. Public so a test can set a position up and hand back. */
    refresh: apply,
    get state() {
      return state
    },
  }
}

export { DEFAULT_SETTINGS }
