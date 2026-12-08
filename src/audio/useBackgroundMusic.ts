import { useEffect, useState } from 'react'

const SONG_URL = `${import.meta.env.BASE_URL}audio/tulip-waltz.mp3`
/** Length of the musical loop the mp3 was encoded from (9,172,800 samples at 44100 Hz). */
const LOOP_SECONDS = 208
/** The song is already mastered low, so this sits a little under full scale. */
const TARGET_VOLUME = 0.6
const FADE_IN_SECONDS = 2
const FADE_OUT_SECONDS = 1.5
const HIDDEN_FADE_OUT_SECONDS = 0.3
/** The bouquet has finished growing by now, so the download never competes with it. */
const PREFETCH_DELAY_MS = 7000
/** Extra wait after a fade-out before suspending, so the ramp has surely reached silence. */
const SUSPEND_MARGIN_MS = 80

export type BackgroundMusic = {
  /** What the visitor asked for: true from a press on until a press off or a failure. */
  isOn: boolean
  /** True while the first download and decode run after a press. */
  isBusy: boolean
  toggle: () => void
}

type MusicSnapshot = Pick<BackgroundMusic, 'isOn' | 'isBusy'>

type GainRamp = {
  fromValue: number
  fromTime: number
  toValue: number
  toTime: number
}

const SILENT_RAMP: GainRamp = { fromValue: 0, fromTime: 0, toValue: 0, toTime: 0 }

/** Safari 17+ exposes the iOS audio session; older browsers and other engines do not. */
type AudioSessionType = 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record'
type NavigatorWithAudioSession = Navigator & { audioSession?: { type: AudioSessionType } }

/** A failure whose message already names the specific cause in plain words. */
class MusicFailure extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MusicFailure'
  }
}

function describeError(error: unknown): string {
  if (error instanceof DOMException || error instanceof Error) {
    return error.message ? `${error.name}: ${error.message}` : error.name
  }
  return String(error)
}

function warnFailure(error: unknown): void {
  const reason =
    error instanceof MusicFailure ? error.message : `an unexpected error happened (${describeError(error)})`
  console.warn(`Background music could not play: ${reason}.`)
}

/** The gain the ramp has reached at `time`, worked out from the ramp itself so it is right in every browser. */
function rampValueAt(ramp: GainRamp, time: number): number {
  if (time >= ramp.toTime || ramp.toTime <= ramp.fromTime) {
    return ramp.toValue
  }
  if (time <= ramp.fromTime) {
    return ramp.fromValue
  }
  const progress = (time - ramp.fromTime) / (ramp.toTime - ramp.fromTime)
  return ramp.fromValue + (ramp.toValue - ramp.fromValue) * progress
}

/** Without this the iPhone ringer switch mutes Web Audio entirely. */
function preferPlaybackAudioSession(): void {
  const audioSession = (navigator as NavigatorWithAudioSession).audioSession
  if (!audioSession || audioSession.type === 'playback') {
    return
  }
  try {
    audioSession.type = 'playback'
  } catch {
    // Some builds expose the session read-only; the music still plays with the ringer on.
  }
}

function createAudioContext(): AudioContext {
  if (typeof window.AudioContext !== 'function') {
    throw new MusicFailure('Web Audio is unavailable in this browser')
  }
  try {
    return new AudioContext({ latencyHint: 'playback' })
  } catch (error) {
    throw new MusicFailure(`the browser refused to create an audio context (${describeError(error)})`)
  }
}

function resumeFailure(error: unknown): MusicFailure {
  if (error instanceof DOMException && error.name === 'NotAllowedError') {
    return new MusicFailure('the browser blocked audio until a direct press on the button')
  }
  return new MusicFailure(`the browser could not start the audio output (${describeError(error)})`)
}

async function fetchSongBytes(): Promise<ArrayBuffer> {
  let response: Response
  try {
    response = await fetch(SONG_URL)
  } catch (error) {
    throw new MusicFailure(
      `the request for ${SONG_URL} failed before the server answered, so the device may be offline (${describeError(error)})`,
    )
  }
  if (!response.ok) {
    throw new MusicFailure(
      response.status === 404
        ? `the file ${SONG_URL} is missing (HTTP 404)`
        : `the server answered HTTP ${response.status} for ${SONG_URL}`,
    )
  }
  // A dev server or static host can answer a missing file with the app's own index page.
  if ((response.headers.get('content-type') ?? '').includes('text/html')) {
    throw new MusicFailure(`the file ${SONG_URL} is missing (the server sent an HTML page in its place)`)
  }
  try {
    return await response.arrayBuffer()
  } catch (error) {
    throw new MusicFailure(`the download of ${SONG_URL} broke off (${describeError(error)})`)
  }
}

async function decodeSong(context: AudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  try {
    return await context.decodeAudioData(bytes)
  } catch (error) {
    throw new MusicFailure(`the browser could not decode the mp3 at ${SONG_URL} (${describeError(error)})`)
  }
}

/**
 * Owns the whole audio graph: one AudioContext, one master GainNode and one looping
 * AudioBufferSourceNode. The visitor's wish (`isWanted`) and the page visibility decide
 * whether sound should be heard; `reconcile` moves the graph toward that, fading the gain
 * and suspending the context once a fade-out has finished. Every reconcile bumps
 * `generation`, so a suspend scheduled by an older fade-out never runs under a newer
 * fade-in. The player survives React StrictMode's detach and attach: detaching closes the
 * graph and attaching starts from idle again.
 */
class BackgroundMusicPlayer {
  private context: AudioContext | null = null
  private gain: GainNode | null = null
  private source: AudioBufferSourceNode | null = null
  private buffer: AudioBuffer | null = null
  private bytesRequest: Promise<ArrayBuffer> | null = null
  private bufferRequest: Promise<AudioBuffer> | null = null
  private ramp: GainRamp = SILENT_RAMP
  private isWanted = false
  private isBusy = false
  private generation = 0
  private loadTicket = 0
  private suspendTimer = 0
  private prefetchTimer = 0
  private onChange: ((snapshot: MusicSnapshot) => void) | null = null
  private lastSnapshot: MusicSnapshot = { isOn: false, isBusy: false }

  attach(onChange: (snapshot: MusicSnapshot) => void): void {
    this.onChange = onChange
    document.addEventListener('visibilitychange', this.handleVisibilityChange)
    if (!this.bytesRequest) {
      this.prefetchTimer = window.setTimeout(() => {
        void this.requestBytes()
      }, PREFETCH_DELAY_MS)
    }
  }

  detach(): void {
    document.removeEventListener('visibilitychange', this.handleVisibilityChange)
    window.clearTimeout(this.prefetchTimer)
    window.clearTimeout(this.suspendTimer)
    this.generation += 1
    this.loadTicket += 1
    this.isWanted = false
    this.isBusy = false
    this.emit()
    this.onChange = null
    const context = this.context
    this.context = null
    this.gain = null
    this.source = null
    // A decode still running belongs to the closed context and may already have detached the
    // bytes, so the next attach downloads and decodes from the start.
    if (!this.buffer && this.bufferRequest) {
      this.bufferRequest = null
      this.bytesRequest = null
    }
    this.ramp = SILENT_RAMP
    if (context) {
      context.close().catch(() => {
        // Closing only fails when the context is already closed.
      })
    }
  }

  /** Runs inside the button's click handler, so the browser counts it as a direct gesture. */
  readonly toggle = (): void => {
    if (this.isWanted && !this.isStalled()) {
      this.stop()
      return
    }
    this.start()
  }

  private readonly handleVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      this.reconcile(HIDDEN_FADE_OUT_SECONDS)
    } else if (this.isWanted) {
      this.reconcile(FADE_IN_SECONDS)
    }
  }

  /**
   * True when the music should be playing but iOS has interrupted or suspended the
   * context behind our back (a call, Siri, another app). A press then restarts it.
   */
  private isStalled(): boolean {
    return (
      this.context !== null &&
      this.source !== null &&
      this.context.state !== 'running' &&
      document.visibilityState === 'visible'
    )
  }

  private start(): void {
    this.isWanted = true
    void this.requestBytes()
    preferPlaybackAudioSession()
    let context: AudioContext
    try {
      context = this.ensureContext()
    } catch (error) {
      this.fail(error)
      return
    }
    this.resumeContext(context, true)

    if (this.buffer) {
      this.isBusy = false
      this.reconcile(FADE_IN_SECONDS)
      this.emit()
      return
    }

    this.isBusy = true
    this.emit()
    this.loadTicket += 1
    const ticket = this.loadTicket
    this.loadBuffer(context).then(
      () => {
        if (ticket !== this.loadTicket || this.context !== context) {
          return
        }
        this.isBusy = false
        if (this.isWanted) {
          this.reconcile(FADE_IN_SECONDS)
        }
        this.emit()
      },
      (error: unknown) => {
        // A newer press waits on the same request and reports for itself.
        if (ticket !== this.loadTicket || this.context !== context || !this.isWanted) {
          return
        }
        this.fail(error)
      },
    )
  }

  private stop(): void {
    this.isWanted = false
    this.isBusy = false
    this.reconcile(FADE_OUT_SECONDS)
    this.emit()
  }

  private fail(error: unknown): void {
    warnFailure(error)
    this.isWanted = false
    this.isBusy = false
    this.reconcile(HIDDEN_FADE_OUT_SECONDS)
    this.emit()
  }

  /** Fetches the mp3 bytes once; a failed request is forgotten so a later press can try again. */
  private requestBytes(): Promise<ArrayBuffer> {
    window.clearTimeout(this.prefetchTimer)
    if (!this.bytesRequest) {
      const request = fetchSongBytes()
      this.bytesRequest = request
      request.catch(() => {
        // The quiet prefetch stays silent; the press that needs the bytes reports the cause.
        if (this.bytesRequest === request) {
          this.bytesRequest = null
        }
      })
    }
    return this.bytesRequest
  }

  private loadBuffer(context: AudioContext): Promise<AudioBuffer> {
    if (this.buffer) {
      return Promise.resolve(this.buffer)
    }
    if (!this.bufferRequest) {
      const request = this.requestBytes().then(async (bytes) => {
        const buffer = await decodeSong(context, bytes)
        this.buffer = buffer
        return buffer
      })
      this.bufferRequest = request
      request.catch(() => {
        if (this.bufferRequest === request) {
          this.bufferRequest = null
          // decodeAudioData detaches the bytes it was given, so a retry downloads them again.
          this.bytesRequest = null
        }
      })
    }
    return this.bufferRequest
  }

  private ensureContext(): AudioContext {
    if (this.context) {
      return this.context
    }
    const context = createAudioContext()
    const gain = context.createGain()
    gain.gain.value = 0
    gain.connect(context.destination)
    this.context = context
    this.gain = gain
    this.ramp = SILENT_RAMP
    return context
  }

  private resumeContext(context: AudioContext, isFromPress: boolean): void {
    // `interrupted` (iOS) and `suspended` both need a resume while music is wanted.
    if (context.state === 'running') {
      return
    }
    context.resume().catch((error: unknown) => {
      // Away from a press iOS may refuse; the next press tries again from the gesture.
      if (isFromPress && this.context === context && this.isWanted) {
        this.fail(resumeFailure(error))
      }
    })
  }

  private ensureSource(context: AudioContext, gain: GainNode, buffer: AudioBuffer): void {
    if (this.source) {
      return
    }
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    // The mp3 holds the 208 s loop with 2304 samples of its own tail in front and 2304 of its
    // own head behind, so the audio is periodic past both ends of the loop. Decoders differ on
    // whether they honour the LAME gapless tag and trim that padding, and any 208 s window
    // inside periodic audio loops seamlessly. The centred window lands inside the audio
    // whether the decoder trimmed everything, nothing or only part of it.
    const bufferSeconds = buffer.duration
    const loopStart = Math.max(0, (bufferSeconds - LOOP_SECONDS) / 2)
    source.loopStart = loopStart
    source.loopEnd = Math.min(bufferSeconds, loopStart + LOOP_SECONDS)
    source.connect(gain)
    source.start(0, loopStart)
    this.source = source
  }

  /**
   * Moves the output toward what should be heard now: the visitor wants music, the song
   * is decoded and the page is visible. Fades up, or fades down and then suspends.
   */
  private reconcile(fadeSeconds: number): void {
    const context = this.context
    const gain = this.gain
    if (!context || !gain) {
      return
    }
    this.generation += 1
    const generation = this.generation
    window.clearTimeout(this.suspendTimer)

    const buffer = this.buffer
    const shouldSound = this.isWanted && buffer !== null && document.visibilityState === 'visible'
    if (shouldSound) {
      this.ensureSource(context, gain, buffer)
      this.resumeContext(context, false)
      this.rampGain(context, gain, TARGET_VOLUME, fadeSeconds)
      return
    }

    this.rampGain(context, gain, 0, fadeSeconds)
    this.suspendTimer = window.setTimeout(
      () => {
        if (generation !== this.generation || this.context !== context) {
          return
        }
        context.suspend().catch(() => {
          // Suspending only fails on a closed context, which is already silent.
        })
      },
      fadeSeconds * 1000 + SUSPEND_MARGIN_MS,
    )
  }

  /** Glides from wherever the gain is right now, so a press mid-fade never jumps. */
  private rampGain(context: AudioContext, gain: GainNode, target: number, seconds: number): void {
    const now = context.currentTime
    const currentValue = rampValueAt(this.ramp, now)
    gain.gain.cancelScheduledValues(now)
    gain.gain.setValueAtTime(currentValue, now)
    gain.gain.linearRampToValueAtTime(target, now + seconds)
    this.ramp = { fromValue: currentValue, fromTime: now, toValue: target, toTime: now + seconds }
  }

  private emit(): void {
    const snapshot: MusicSnapshot = { isOn: this.isWanted, isBusy: this.isBusy }
    if (snapshot.isOn === this.lastSnapshot.isOn && snapshot.isBusy === this.lastSnapshot.isBusy) {
      return
    }
    this.lastSnapshot = snapshot
    this.onChange?.(snapshot)
  }
}

/**
 * Background music for the bouquet. Nothing plays until the visitor presses the toggle;
 * the bytes are prefetched quietly once the bouquet has grown, and decoded on the first press.
 * Keep the hook inside the toggle so its state changes never re-render the stage.
 */
export function useBackgroundMusic(): BackgroundMusic {
  const [player] = useState(() => new BackgroundMusicPlayer())
  const [snapshot, setSnapshot] = useState<MusicSnapshot>({ isOn: false, isBusy: false })

  useEffect(() => {
    player.attach(setSnapshot)
    return () => player.detach()
  }, [player])

  return { isOn: snapshot.isOn, isBusy: snapshot.isBusy, toggle: player.toggle }
}
