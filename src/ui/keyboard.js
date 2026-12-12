/**
 * Playing from the keyboard.
 *
 * A cursor walks the board with the arrow keys; Space or Enter does what a tap would on the
 * card under it, so picking up and putting down share the pointer's selection. The cursor is
 * hidden until a key is used and put away again when the board is touched, the way focus rings
 * work. Each move is read out through a live region for screen readers.
 */
import { cardName } from './assets.js'
import { cursorOn, moveCursor, settle, startPile } from './cursor.js'

/** @typedef {any} GameState */
/** @typedef {import('../games/variant.js').Variant} Variant */
/** @typedef {import('./cursor.js').Cursor} Cursor */
/** @typedef {import('./cursor.js').Direction} Direction */

/** @type {Record<string, Direction>} */
const ARROWS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }

/**
 * @param {object} options
 * @param {HTMLElement} options.boardElement
 * @param {(text: string) => void} options.announce speaks to screen readers
 * @param {ReturnType<typeof import('./board.js').createBoard>} options.board
 * @param {ReturnType<typeof import('./drag.js').createDragController>} options.drag
 * @param {() => GameState} options.getState
 * @param {() => Variant} options.getVariant
 * @param {() => boolean} options.isBlocked true while the board is not the player's, such as
 *   during the win cascade or with a menu open
 */
export function createKeyboardController(options) {
  const { boardElement, board, drag, getState, getVariant, isBlocked } = options
  const nav = () => getVariant().navigation
  /** @param {GameState} state @param {string} pileId */
  const getPile = (state, pileId) => getVariant().getPile(state, pileId)

  /** @type {Cursor} */
  let cursor = cursorOn(getState(), startPile(nav()), nav())
  let visible = false

  function draw() {
    if (!visible) {
      board.setCursor(null)
      return
    }
    board.setCursor({ pile: cursor.pile, index: cursor.index })
  }

  /** What the cursor is on, and what is being held, in words. */
  function describe() {
    const pile = getPile(getState(), cursor.pile)
    const label = getVariant().pileLabel(cursor.pile)

    let where
    if (cursor.pile === 'stock') where = pile.length ? `${label}, ${pile.length} cards` : `${label}, empty`
    else if (cursor.index < 0) where = `${label}, empty`
    else {
      const more = pile.length - 1 - cursor.index
      const name = cardName(pile[cursor.index])
      where = `${more ? `${name} and ${more} more` : name}, ${label}`
    }

    const held = drag.selection
    if (!held) return where
    const first = getPile(getState(), held.from)[held.index]
    if (!first) return where
    const count = held.cards.length
    return `${where}. Holding ${cardName(first)}${count > 1 ? ` and ${count - 1} more` : ''}`
  }

  function announce() {
    options.announce(describe())
  }

  function show() {
    visible = true
    if (document.activeElement !== boardElement) boardElement.focus({ preventScroll: true })
    draw()
  }

  function hide() {
    visible = false
    draw()
  }

  /** @param {KeyboardEvent} event */
  function onKeyDown(event) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
    // Keys belong to whatever has focus -- a menu, a dialog, a button -- unless that is the board
    // or nothing at all.
    const target = event.target
    if (target !== boardElement && target !== document.body && target !== document.documentElement) return
    if (isBlocked()) return

    const direction = ARROWS[event.key]
    if (direction) {
      event.preventDefault()
      // The first press only brings the cursor out, so the player sees where they start.
      if (visible) cursor = moveCursor(getState(), cursor, direction, nav())
      show()
      announce()
      return
    }

    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      show()
      drag.activate(cursor.pile, cursor.index)
      cursor = settle(getState(), cursor, nav())
      draw()
      announce()
      return
    }

    if (event.key === 'f' || event.key === 'F') {
      event.preventDefault()
      show()
      const top = getPile(getState(), cursor.pile).length - 1
      if (cursor.index === top) drag.sendHome(cursor.pile)
      cursor = settle(getState(), cursor, nav())
      draw()
      announce()
      return
    }

    if (event.key === 'Escape' && drag.selection) {
      event.preventDefault()
      drag.clearSelection()
      announce()
    }
  }

  document.addEventListener('keydown', onKeyDown)
  boardElement.addEventListener('pointerdown', hide)
  // Tabbing onto the board brings the cursor out; a click that focuses it does not.
  boardElement.addEventListener('focus', () => {
    if (!boardElement.matches(':focus-visible')) return
    show()
    announce()
  })

  return {
    /** Keeps the cursor on a real card after the game changes. Call after every render. */
    sync() {
      cursor = settle(getState(), cursor, nav())
      draw()
    },

    /** Starts the cursor over for a new deal. */
    reset() {
      cursor = cursorOn(getState(), startPile(nav()), nav())
      draw()
    },
  }
}
