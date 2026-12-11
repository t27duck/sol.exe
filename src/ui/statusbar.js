/**
 * The status bar: score, clock and game number on the left, and a line of commentary on the right.
 * Each of the three left-hand cells shows only when it has something to say.
 */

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
     * @param {object} shown
     * @param {string|null} shown.score the score as the game words it, or `null` for none
     * @param {number|null} shown.elapsed seconds on the clock, or `null` for an untimed game
     * @param {number} shown.gameNumber
     */
    update({ score, elapsed, gameNumber }) {
      elements.score.hidden = score === null
      elements.score.textContent = score ?? ''

      elements.time.hidden = elapsed === null
      elements.time.textContent = `Time: ${formatTime(elapsed ?? 0)}`

      elements.game.textContent = `Game #${gameNumber}`

      // Lets a narrow screen drop the game number when the score or clock already needs the room.
      elements.root.toggleAttribute('data-crowded', score !== null || elapsed !== null)
    },
  }
}
