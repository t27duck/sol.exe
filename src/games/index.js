/**
 * Every game the app can play, in the order the Game menu lists them.
 */
import { golf } from './golf.js'
import { klondike } from './klondike.js'
import { pyramid } from './pyramid.js'
import { spider } from './spider.js'
import { tripeaks } from './tripeaks.js'

/** @typedef {import('./variant.js').Variant} Variant */

/** @type {Variant[]} */
export const VARIANTS = [klondike, spider, pyramid, tripeaks, golf]

/**
 * @param {string} id
 * @returns {Variant} the game with that id, or Klondike for an id this build does not know
 */
export function variantFor(id) {
  return VARIANTS.find((variant) => variant.id === id) ?? klondike
}
