/**
 * Draws the board.
 *
 * Every card element is created once per deal shape and then only ever moved: position is a CSS
 * transform, so a re-render is a handful of custom-property writes and the browser animates the
 * difference on the compositor. Nothing is added to or removed from the DOM during play -- only
 * switching to a game with different piles or a different pack rebuilds it.
 */
import { faceOf } from '../engine/deck.js'
import { CARD_FACES, backUrl, cardName } from './assets.js'

/** @typedef {import('./layout.js').Layout} Layout */
/** @typedef {import('../state/storage.js').Settings} Settings */
/** @typedef {import('../games/variant.js').Variant} Variant */
/** @typedef {import('../engine/deck.js').Card} Card */

/**
 * Added to a moving card's stacking order for the length of its slide. Its resting place may
 * stack under piles it has to cross -- a foundation sits under every tableau column -- so it
 * flies above the board and settles into place when it lands. Still below a drag (1000+).
 */
const IN_FLIGHT_Z = 200

/**
 * @param {{ board: HTMLElement, piles: HTMLElement, cards: HTMLElement }} elements
 */
export function createBoard(elements) {
  /** @type {Map<string, HTMLElement>} */
  const pileElements = new Map()
  /** @type {Map<string, HTMLElement>} */
  const cardElements = new Map()

  /** @type {Variant|null} */
  let variant = null
  /** What the board was last built for, so a new deal of the same game keeps its elements. */
  let builtFor = ''

  /**
   * The keyboard cursor: one outline drawn above every card, around the run Enter would pick
   * up. Outlining the card itself would leave it hidden under the cards stacked on top.
   */
  const ring = document.createElement('div')
  ring.className = 'board__cursor'
  ring.hidden = true

  /** A game's panel on the felt, such as Spider's score box. Built only for games that have one. */
  /** @type {HTMLElement|null} */
  let panel = null

  /** @param {string} id @param {Variant} game */
  function createPile(id, game) {
    const pile = document.createElement('div')
    pile.className = `pile pile--${game.pileKind(id)}`
    pile.dataset.pile = id
    pile.setAttribute('aria-label', game.pileLabel(id))
    pileElements.set(id, pile)
    elements.piles.append(pile)
  }

  /** @param {Card} card */
  function createCardElement(card) {
    const element = document.createElement('div')
    element.className = 'card card--down'
    element.dataset.card = card.id
    element.setAttribute('role', 'img')
    element.setAttribute('aria-label', cardName(card))

    const face = document.createElement('img')
    face.className = 'card__face'
    face.src = CARD_FACES[faceOf(card)]
    face.alt = ''
    face.draggable = false
    element.append(face)

    // Landing: drop back to the stacking order the last render gave the card's pile.
    /** @param {TransitionEvent} event */
    const land = (event) => {
      if (event.propertyName !== 'transform' || !element.classList.contains('card--moving')) return
      element.classList.remove('card--moving')
      element.style.zIndex = element.dataset.z ?? ''
    }
    element.addEventListener('transitionend', land)
    // A slide sent back where it started before it got going -- drawing a card and dealing
    // again straight away -- is cancelled with nothing to replace it, so no transitionend
    // follows and the card would stay lifted for good. A slide redirected mid-flight is
    // cancelled too, but its replacement is already running and will land it.
    element.addEventListener('transitioncancel', (event) => {
      const stillSliding = element
        .getAnimations()
        .some((animation) => animation instanceof CSSTransition && animation.transitionProperty === 'transform')
      if (!stillSliding) land(event)
    })

    cardElements.set(card.id, element)
    elements.cards.append(element)
  }

  /** @type {Layout|null} */
  let layout = null

  /**
   * @param {HTMLElement} element
   * @param {number} x
   * @param {number} y
   */
  function place(element, x, y) {
    element.style.setProperty('--x', `${x}px`)
    element.style.setProperty('--y', `${y}px`)
  }

  return {
    /**
     * Builds the piles and cards a game needs. Cheap to call on every deal: the board is only
     * rebuilt when the game, or the pack it is dealt from, has changed.
     * @param {Variant} game
     * @param {any} state
     */
    setup(game, state) {
      const cards = game.allCards(state)
      const key = `${game.id}:${cards
        .map((card) => card.id)
        .sort()
        .join(',')}`
      variant = game
      if (key === builtFor) return
      builtFor = key

      pileElements.clear()
      cardElements.clear()
      elements.piles.replaceChildren()
      elements.cards.replaceChildren()
      for (const id of game.pileIds) createPile(id, game)
      for (const card of cards) createCardElement(card)
      elements.cards.append(ring)

      panel = null
      if (game.panel) {
        panel = document.createElement('div')
        panel.className = 'board__panel'
        panel.setAttribute('role', 'status')
        elements.piles.append(panel)
      }
      elements.board.dataset.game = game.id
    },

    /** @returns {Layout|null} the geometry the last render used */
    get layout() {
      return layout
    },

    /** @param {string} cardId */
    elementFor(cardId) {
      return cardElements.get(cardId)
    },

    /** @param {string} pileId */
    pileElementFor(pileId) {
      return pileElements.get(pileId)
    },

    /** @param {Settings} settings */
    applySettings(settings) {
      elements.board.style.setProperty('--card-back', `url("${backUrl(settings.cardBack)}")`)
    },

    /**
     * @param {any} state
     * @param {Layout} next
     */
    render(state, next) {
      const game = /** @type {Variant} */ (variant)
      layout = next
      elements.board.style.setProperty('--card-w', `${next.cardW}px`)
      elements.board.style.setProperty('--card-h', `${next.cardH}px`)

      const stock = pileElements.get('stock')
      if (stock) {
        const marker = game.stockMarker(state)
        stock.classList.toggle('pile--recyclable', marker === 'recyclable')
        stock.classList.toggle('pile--dead', marker === 'dead')
      }

      if (panel) {
        const box = next.panel
        panel.hidden = !box || !game.panel
        if (box && game.panel) {
          place(panel, box.x, box.y)
          panel.style.width = `${box.width}px`
          panel.style.height = `${box.height}px`
          const rows = game.panel(state)
          const text = rows.map(([label, value]) => `${label}\t${value}`).join('\n')
          // Rebuilt only when the words change, so a screen reader is not told the same thing twice.
          if (panel.dataset.text !== text) {
            panel.dataset.text = text
            panel.replaceChildren(
              ...rows.map(([label, value]) => {
                const row = document.createElement('div')
                row.className = 'board__panel-row'
                const name = document.createElement('span')
                name.textContent = label
                const amount = document.createElement('span')
                amount.textContent = value
                row.append(name, amount)
                return row
              }),
            )
          }
        }
      }

      // A re-layout snaps every card into place rather than sliding it, so nothing is in flight.
      const instant = elements.board.classList.contains('board--instant')

      let z = 1
      // A game may stack its cards in an order of its own, such as sorted onto suit piles.
      const order = game.stackOrder?.(state)
      const restack = order ? new Map(order.map((id, index) => [id, index + 1])) : null
      for (const pileId of game.pileIds) {
        const origin = next.piles[pileId]
        const pileElement = pileElements.get(pileId)
        if (pileElement) place(pileElement, origin.x, origin.y)

        const pile = game.getPile(state, pileId)
        const offsets = game.cardOffsets(next, pileId, pile, state)

        pile.forEach((card, index) => {
          const element = /** @type {HTMLElement} */ (cardElements.get(card.id))
          const x = origin.x + offsets[index].x
          const y = origin.y + offsets[index].y
          const moved =
            element.style.getPropertyValue('--x') !== `${x}px` ||
            element.style.getPropertyValue('--y') !== `${y}px`
          const changedPile = element.dataset.pile !== undefined && element.dataset.pile !== pileId
          // A card let go from a drag flies too, even back to its own pile: the way home can
          // cross the columns to its right, which stack above it.
          const dropped = 'dropped' in element.dataset
          delete element.dataset.dropped

          if (instant) element.classList.remove('card--moving')
          else if ((changedPile || dropped) && moved) element.classList.add('card--moving')

          place(element, x, y)
          const depth = restack?.get(card.id) ?? z
          z++
          element.dataset.z = String(depth)
          const lift = element.classList.contains('card--moving') ? IN_FLIGHT_Z : 0
          element.style.zIndex = String(lift + depth)
          element.classList.toggle('card--down', !card.faceUp)
          element.dataset.pile = pileId
          element.dataset.index = String(index)
          element.setAttribute('aria-hidden', card.faceUp ? 'false' : 'true')
        })
      }
    },

    /**
     * Rectangles a dragged card can be dropped on. A tableau column's target grows with the
     * column so the whole visible stack is a valid place to aim at, not just its top card.
     * @param {any} state
     * @returns {{ id: string, x: number, y: number, width: number, height: number }[]}
     */
    dropTargets(state) {
      if (!layout || !variant) return []
      const geometry = layout
      const game = variant

      return game.dropTargetIds.map((id) => {
        const origin = geometry.piles[id]
        const pile = game.getPile(state, id)
        const offsets = game.cardOffsets(geometry, id, pile, state)
        const last = offsets[offsets.length - 1] ?? { x: 0, y: 0 }
        return {
          id,
          x: origin.x,
          y: origin.y,
          width: geometry.cardW + last.x,
          height: geometry.cardH + last.y,
        }
      })
    },

    /** @param {string|null} pileId highlight a pile as the current drop target */
    highlightDrop(pileId) {
      for (const [id, element] of pileElements) {
        element.classList.toggle('pile--drop', id === pileId)
      }
    },

    /**
     * Lets go of dragged cards. The next render sends them to wherever they belong, above the
     * rest of the board until they land.
     * @param {string[]} cardIds
     */
    releaseDrag(cardIds) {
      for (const id of cardIds) {
        const element = /** @type {HTMLElement} */ (cardElements.get(id))
        element.classList.remove('card--dragging', 'card--ghost')
        element.style.zIndex = ''
        element.dataset.dropped = ''
      }
    },

    /**
     * Rings the keyboard cursor around a pile's cards from `index` to the top, or around an
     * empty pile's outline when `index` is -1. `null` hides it.
     * @param {{ pile: string, index: number } | null} target
     */
    setCursor(target) {
      /** @type {HTMLElement[]} */
      const run = []
      for (const element of cardElements.values()) {
        const inRun =
          target !== null &&
          element.dataset.pile === target.pile &&
          target.index >= 0 &&
          Number(element.dataset.index) >= target.index
        if (inRun) run.push(element)
        element.classList.toggle('card--cursor', inRun && Number(element.dataset.index) === target?.index)
      }
      for (const [id, element] of pileElements) {
        element.classList.toggle('pile--cursor', target !== null && run.length === 0 && id === target.pile)
      }

      if (!target || !layout) {
        ring.hidden = true
        return
      }

      const corners = run.length
        ? run.map((element) => ({
            x: Number.parseFloat(element.style.getPropertyValue('--x')),
            y: Number.parseFloat(element.style.getPropertyValue('--y')),
          }))
        : [layout.piles[target.pile]]
      const x = Math.min(...corners.map((corner) => corner.x))
      const y = Math.min(...corners.map((corner) => corner.y))
      const right = Math.max(...corners.map((corner) => corner.x)) + layout.cardW
      const bottom = Math.max(...corners.map((corner) => corner.y)) + layout.cardH

      place(ring, x, y)
      ring.style.width = `${right - x}px`
      ring.style.height = `${bottom - y}px`
      ring.hidden = false
    },

    /** @param {string[]} cardIds */
    setSelection(cardIds) {
      const selected = new Set(cardIds)
      for (const [id, element] of cardElements) {
        element.classList.toggle('card--selected', selected.has(id))
      }
    },

    /**
     * Marks which cards the player can pick up, so the cursor and hit area match the rules.
     * @param {(cardId: string) => boolean} isPlayable
     */
    markPlayable(isPlayable) {
      for (const [id, element] of cardElements) {
        element.classList.toggle('card--playable', isPlayable(id))
      }
    },

    /** @returns {HTMLElement[]} every card element, for the win cascade to copy */
    allCards() {
      return [...cardElements.values()]
    },
  }
}
