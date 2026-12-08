import { BackgroundMusicToggle } from './audio/BackgroundMusicToggle'
import { AsciiStage } from './components/AsciiStage'

export default function App() {
  return (
    <>
      <AsciiStage />
      <p className="dedication">for Philippine</p>
      <BackgroundMusicToggle />
    </>
  )
}
