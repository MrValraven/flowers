import { PiSpeakerSimpleHighLight, PiSpeakerSimpleSlashLight } from 'react-icons/pi'
import { useBackgroundMusic } from './useBackgroundMusic'
import './BackgroundMusicToggle.css'

/**
 * The quiet speaker button in the top-right corner. It owns the music state itself, so a
 * press re-renders this button alone.
 */
export function BackgroundMusicToggle() {
  const { isOn, isBusy, toggle } = useBackgroundMusic()

  return (
    <button
      type="button"
      className={isOn ? 'music-toggle is-on' : 'music-toggle'}
      aria-label={isOn ? 'Pause music' : 'Play music'}
      aria-pressed={isOn}
      aria-busy={isBusy ? true : undefined}
      onClick={toggle}
    >
      <span className="music-toggle-face">
        <PiSpeakerSimpleSlashLight className="music-toggle-icon music-toggle-icon-off" aria-hidden="true" />
        <PiSpeakerSimpleHighLight className="music-toggle-icon music-toggle-icon-on" aria-hidden="true" />
      </span>
    </button>
  )
}
