/**
 * Speaking to screen readers through an `aria-live` region.
 *
 * Writing the same text into a live region twice usually goes unheard -- the reader sees no
 * change -- so a repeat is told apart from the last message by a trailing no-break space, which
 * is silent but still counts as new text.
 */

/**
 * @param {HTMLElement} region an element with `aria-live` set
 * @returns {(text: string) => void}
 */
export function createAnnouncer(region) {
  let last = ''
  let flip = false

  return (text) => {
    if (text === last) flip = !flip
    else flip = false
    last = text
    region.textContent = flip ? `${text} ` : text
  }
}
