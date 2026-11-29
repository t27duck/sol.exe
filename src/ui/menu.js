/**
 * The Windows menu bar: Game and Help, with drop-downs that open on click and behave for the
 * keyboard as well as the mouse. F10, or Alt on its own, opens the first menu from the keyboard.
 */

/**
 * @typedef {object} MenuItem
 * @property {string} [label]
 * @property {string} [shortcut] accelerator text shown on the right
 * @property {() => void} [action]
 * @property {boolean} [checked] renders a bullet, for the radio-like options
 * @property {boolean} [disabled]
 * @property {boolean} [separator]
 */

/**
 * @typedef {object} Menu
 * @property {string} id
 * @property {string} label
 * @property {() => MenuItem[]} items resolved when the menu opens, so state is always current
 */

/**
 * @param {HTMLElement} bar
 * @param {Menu[]} menus
 */
export function createMenuBar(bar, menus) {
  /** @type {HTMLElement|null} */
  let openList = null
  /** @type {HTMLButtonElement|null} */
  let openButton = null
  /** @type {Menu|null} */
  let openMenu = null
  /**
   * Where focus was before the keyboard opened a menu, so Escape can hand it back.
   * @type {HTMLElement|null}
   */
  let returnFocus = null

  /** @type {Map<string, HTMLButtonElement>} */
  const buttons = new Map()

  function close() {
    openList?.remove()
    openButton?.setAttribute('aria-expanded', 'false')
    openList = null
    openButton = null
    openMenu = null
    returnFocus = null
  }

  /** Closes the menu and puts focus back where it was before the keyboard opened it. */
  function dismiss() {
    const back = returnFocus ?? openButton
    returnFocus = null
    close()
    back?.focus()
  }

  /** @param {Element|null} list */
  function focusFirst(list) {
    /** @type {HTMLElement|null} */ (list?.querySelector('button:not(:disabled)') ?? null)?.focus()
  }

  /**
   * Opens a menu from the keyboard, with its first item focused.
   * @param {number} index
   */
  function openFromKeyboard(index) {
    const menu = menus[(index + menus.length) % menus.length]
    const button = buttons.get(menu.id)
    if (!button) return
    const active = document.activeElement
    const back = openList
      ? returnFocus
      : active instanceof HTMLElement && active !== document.body
        ? active
        : null
    open(menu, button)
    returnFocus = back
    focusFirst(openList)
  }

  /**
   * @param {Menu} menu
   * @param {HTMLButtonElement} button
   */
  function open(menu, button) {
    close()

    const list = document.createElement('div')
    list.className = 'menu'
    list.setAttribute('role', 'menu')
    list.setAttribute('aria-label', menu.label)

    for (const item of menu.items()) {
      if (item.separator) {
        const rule = document.createElement('div')
        rule.className = 'menu__separator'
        rule.setAttribute('role', 'separator')
        list.append(rule)
        continue
      }

      const entry = document.createElement('button')
      entry.type = 'button'
      entry.className = 'menu__item'
      entry.setAttribute('role', item.checked === undefined ? 'menuitem' : 'menuitemradio')
      if (item.checked !== undefined) entry.setAttribute('aria-checked', String(item.checked))
      entry.disabled = Boolean(item.disabled)

      const label = document.createElement('span')
      label.textContent = item.label ?? ''
      entry.append(label)

      if (item.shortcut) {
        const shortcut = document.createElement('span')
        shortcut.className = 'menu__shortcut'
        shortcut.textContent = item.shortcut
        entry.append(shortcut)
      }

      entry.addEventListener('click', () => {
        close()
        item.action?.()
      })
      list.append(entry)
    }

    const bounds = button.getBoundingClientRect()
    list.style.left = `${bounds.left}px`
    list.style.top = `${bounds.bottom}px`
    document.body.append(list)

    // Keep the menu on screen when it opens near an edge. A tall drop-down on a phone held
    // sideways can outrun the bottom of the screen, and rides up over the bar rather than
    // leaving its last item out of reach.
    const opened = list.getBoundingClientRect()
    const overflowX = opened.right - window.innerWidth + 4
    if (overflowX > 0) list.style.left = `${Math.max(2, bounds.left - overflowX)}px`
    const overflowY = opened.bottom - window.innerHeight + 4
    if (overflowY > 0) list.style.top = `${Math.max(2, bounds.bottom - overflowY)}px`

    button.setAttribute('aria-expanded', 'true')
    openList = list
    openButton = button
    openMenu = menu
  }

  for (const menu of menus) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'menubar__button'
    button.textContent = menu.label
    button.dataset.menu = menu.id
    button.setAttribute('role', 'menuitem')
    button.setAttribute('aria-haspopup', 'true')
    button.setAttribute('aria-expanded', 'false')

    button.addEventListener('click', (event) => {
      event.stopPropagation()
      if (openButton === button) close()
      else open(menu, button)
    })
    // Once one menu is open, sliding across the bar switches between them, as in Windows.
    // Only for a mouse: a finger raises `pointerenter` on the way down, so on a touch screen
    // this would open the menu the tap is about to land on and the click would close it again.
    button.addEventListener('pointerenter', (event) => {
      if (event.pointerType !== 'mouse') return
      if (openButton && openButton !== button) open(menu, button)
    })

    buttons.set(menu.id, button)
    bar.append(button)
  }

  document.addEventListener('pointerdown', (event) => {
    if (!openList) return
    const target = /** @type {Node} */ (event.target)
    if (!openList.contains(target) && !bar.contains(target)) close()
  })

  /** Whether Alt has been pressed on its own, which opens the menu bar when it is let go. */
  let altAlone = false

  document.addEventListener('keydown', (event) => {
    altAlone = event.key === 'Alt' && !event.repeat
    if (event.defaultPrevented) return

    if (event.key === 'F10' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      if (openList) dismiss()
      else if (!document.querySelector('dialog[open]')) openFromKeyboard(0)
      return
    }

    if (!openList) return

    if (event.key === 'Escape') {
      dismiss()
      event.preventDefault()
      return
    }

    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      const current = menus.indexOf(/** @type {Menu} */ (openMenu))
      openFromKeyboard(current + (event.key === 'ArrowRight' ? 1 : -1))
      event.preventDefault()
      return
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const entries = [...openList.querySelectorAll('button:not(:disabled)')]
      if (entries.length === 0) return
      const current = entries.indexOf(/** @type {Element} */ (document.activeElement))
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = (current + step + entries.length + (current === -1 ? 1 : 0)) % entries.length
      const target = /** @type {HTMLElement} */ (entries[next])
      target.focus()
      event.preventDefault()
    }
  })

  document.addEventListener('keyup', (event) => {
    if (event.key !== 'Alt' || !altAlone) return
    altAlone = false
    if (document.querySelector('dialog[open]')) return
    event.preventDefault()
    if (openList) dismiss()
    else openFromKeyboard(0)
  })

  // Alt-Tabbing away leaves a lone Alt behind that must not open the menu on the way back.
  window.addEventListener('blur', () => {
    altAlone = false
  })

  return {
    close,
    /** @returns {boolean} whether a drop-down is showing */
    get isOpen() {
      return openList !== null
    },
  }
}
