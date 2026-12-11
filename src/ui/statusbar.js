/**
 * The status bar: score, clock and game number on the left, and a line of commentary on the right.
 * Each of the three left-hand cells shows only when it has something to say.
 */
import { displayScore } from '../engine/game.js'

/** @typedef {import('../engine/game.js').GameState} GameState */

/**
 * @param {number} seconds
 * @returns {string} `m:ss`, or `h:mm:ss` once a game runs long
 */
export function formatTime(seconds) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = Math.floor(seconds % 60)
  const padded = `${minutes.toString().padStart(hours ? 2 : 1, '0')}:${rest
    .toString()
    .padStart(2, '0')}`
  return hours ? `${hours}:${padded}` : padded
}

/**
 * @param {{ root: HTMLElement, score: HTMLElement, time: HTMLElement, game: HTMLElement, message: HTMLElement }} elements
 */
export function createStatusBar(elements) {
  return {
    /** @param {boolean} visible */
    setVisible(visible) {
      elements.root.hidden = !visible
    },

    /**
     * The message cell is a live region, so it is only touched when the words change: apply()
     * sets it after every move, and a screen reader would otherwise repeat "No more moves" each
     * time.
     * @param {string} text
     */
    setMessage(text) {
      if (elements.message.textContent !== text) elements.message.textContent = text
    },

    /**
     * @param {GameState} state
     * @param {import('../state/storage.js').Settings} settings
     * @param {number} vegasTotal balance carried in from previous Vegas games
     */
    update(state, settings, vegasTotal) {
      const carried = settings.scoring === 'vegas' && settings.keepScore ? vegasTotal : 0

      elements.score.hidden = settings.scoring === 'none'
      elements.score.textContent =
        settings.scoring === 'vegas'
          ? `Score: $${displayScore(state, carried)}`
          : `Score: ${displayScore(state)}`

      elements.time.hidden = !settings.timed
      elements.time.textContent = `Time: ${formatTime(state.elapsed)}`

      elements.game.textContent = `Game #${state.gameNumber}`

      // Lets a narrow screen drop the game number when the score or clock already needs the room.
      elements.root.toggleAttribute('data-crowded', settings.scoring !== 'none' || settings.timed)
    },
  }
}
