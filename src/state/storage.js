/**
 * Everything the game remembers between visits: options, statistics, and the game in progress.
 *
 * Local storage can be unavailable (private browsing, a browser configured to block it) or full.
 * None of that should stop a game of solitaire, so every access is guarded and failures simply
 * mean the app runs without persistence for that session.
 */
/** @typedef {import('../engine/scoring.js').ScoringMode} ScoringMode */

const KEYS = {
  settings: 'solexe.settings',
  stats: 'solexe.stats',
  game: 'solexe.game',
}

/**
 * Each game keeps its own statistics and its own game in progress, so switching between them
 * never costs the player a hand. Klondike, which came first, keeps the bare keys it always had.
 * @param {string} base
 * @param {string} gameId
 */
const keyFor = (base, gameId) => (gameId === 'klondike' ? base : `${base}.${gameId}`)

/**
 * @typedef {object} Settings
 * @property {1|3} drawCount
 * @property {ScoringMode} scoring
 * @property {boolean} keepScore carry the Vegas balance across games
 * @property {boolean} timed
 * @property {boolean} statusBar
 * @property {boolean} outlineDragging drag an outline instead of the card itself
 * @property {boolean} autoFinish play the rest of the game once no face-down cards remain
 * @property {string} cardBack slug of the chosen back, e.g. `robot`
 * @property {string} game which solitaire is being played, e.g. `klondike`
 * @property {number} spiderSuits how many suits Spider deals: 1, 2 or 4
 * @property {1|3} pyramidDraw cards Pyramid turns from the stock at a time
 * @property {number} pyramidPasses times through the deck Pyramid allows: 1, 3, or 0 for no limit
 * @property {boolean} golfWrap whether Golf counts King and Ace as neighbours
 * @property {boolean} golfKingsBlock whether nothing may be played on a King in Golf
 * @property {number} golfPasses times through the deck Golf allows: 1, 3, or 0 for no limit
 */

/** @type {Settings} */
export const DEFAULT_SETTINGS = {
  drawCount: 1,
  scoring: 'standard',
  keepScore: false,
  timed: false,
  statusBar: true,
  outlineDragging: false,
  autoFinish: true,
  cardBack: 'fish-blue',
  game: 'klondike',
  spiderSuits: 1,
  pyramidDraw: 3,
  pyramidPasses: 0,
  golfWrap: false,
  golfKingsBlock: false,
  golfPasses: 1,
}

/**
 * @typedef {object} Stats
 * @property {number} played
 * @property {number} won
 * @property {number} streak current run of wins
 * @property {number} bestStreak
 * @property {number} bestTime seconds; `0` means no timed win yet
 * @property {number} bestScore
 * @property {number} vegasTotal running Vegas balance when "keep score" is on
 */

/** @type {Stats} */
export const DEFAULT_STATS = {
  played: 0,
  won: 0,
  streak: 0,
  bestStreak: 0,
  bestTime: 0,
  bestScore: 0,
  vegasTotal: 0,
}

/** @type {Storage|null|undefined} the answer {@link store} settled on; `undefined` until asked */
let cachedStore

/**
 * Checked once and remembered: the game saves every second while the clock runs, and probing
 * on each save would add two writes to every one it makes.
 * @returns {Storage|null} local storage, or `null` when the browser will not give us one
 */
function store() {
  if (cachedStore !== undefined) return cachedStore
  try {
    const storage = globalThis.localStorage
    // Touch it: Safari in private mode hands back an object that throws only on write.
    const probe = '__solexe__'
    storage.setItem(probe, probe)
    storage.removeItem(probe)
    cachedStore = storage
  } catch {
    cachedStore = null
  }
  return cachedStore
}

/**
 * @param {string} key
 * @returns {unknown}
 */
function read(key) {
  try {
    const raw = store()?.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/**
 * @param {string} key
 * @param {unknown} value
 */
function write(key, value) {
  try {
    store()?.setItem(key, JSON.stringify(value))
  } catch {
    // A full or read-only storage is not worth interrupting the game for.
  }
}

/** @param {string} key */
function remove(key) {
  try {
    store()?.removeItem(key)
  } catch {
    // See write().
  }
}

/**
 * Merges a stored object over defaults, keeping only keys the defaults declare so an old or
 * tampered-with record cannot introduce unexpected fields.
 * @template {Record<string, any>} T
 * @param {T} defaults
 * @param {unknown} stored
 * @returns {T}
 */
function withDefaults(defaults, stored) {
  const result = { ...defaults }
  if (stored && typeof stored === 'object') {
    for (const key of /** @type {(keyof T)[]} */ (Object.keys(defaults))) {
      const value = /** @type {any} */ (stored)[key]
      if (value !== undefined && typeof value === typeof defaults[key]) result[key] = value
    }
  }
  return result
}

/** @returns {Settings} */
export function loadSettings() {
  return withDefaults(DEFAULT_SETTINGS, read(KEYS.settings))
}

/** @param {Settings} settings */
export function saveSettings(settings) {
  write(KEYS.settings, settings)
}

/** @param {string} [gameId] @returns {Stats} */
export function loadStats(gameId = 'klondike') {
  return withDefaults(DEFAULT_STATS, read(keyFor(KEYS.stats, gameId)))
}

/** @param {Stats} stats @param {string} [gameId] */
export function saveStats(stats, gameId = 'klondike') {
  write(keyFor(KEYS.stats, gameId), stats)
}

/** @param {string} [gameId] */
export function clearStats(gameId = 'klondike') {
  remove(keyFor(KEYS.stats, gameId))
}

/**
 * @param {string} gameId
 * @param {unknown} snapshot the game as its own serializer wrote it
 */
export function saveGame(gameId, snapshot) {
  write(keyFor(KEYS.game, gameId), snapshot)
}

/**
 * @param {string} gameId
 * @returns {unknown} the raw snapshot, for the game's own deserializer to vet
 */
export function loadGame(gameId) {
  return read(keyFor(KEYS.game, gameId))
}

/** @param {string} gameId */
export function clearGame(gameId) {
  remove(keyFor(KEYS.game, gameId))
}
