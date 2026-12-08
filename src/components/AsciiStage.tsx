import { useEffect, useRef, useState } from 'react'
import { BOUQUET_BOUNDS, LOWEST_STEM_END_ROW, sceneOriginFor } from '../ascii/footprint'
import { Grid } from '../ascii/grid'
import { CanvasGridRenderer, effectivePixelRatio, loadRendererFont, type GridLayout } from '../ascii/renderer'
import { SCENE_COLUMNS, SCENE_FINISHED_MS, SCENE_ROWS, drawScene } from '../ascii/scene'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'
const BOUQUET_LABEL = 'ASCII art bouquet of tulips in red, pink, yellow, orange, purple and white'
const MAXIMUM_FRAME_STEP_MS = 250
/** The first frame waits at most this long for the bundled font; if it arrives later the layout is measured again. */
const FONT_WAIT_LIMIT_MS = 1200
const FPS_QUERY_FLAG = 'fps'
const FPS_REPORT_INTERVAL_MS = 500

/** Phones get a slimmer margin around the bouquet, so its glyphs come out as large as the screen allows. */
const NARROW_SCREEN_MAXIMUM_WIDTH = 500
const NARROW_SCREEN_MARGIN_RATIO = 0.04

/**
 * The viewport fits the bouquet's own bounds (with its widest sway), measured
 * from the scene centre the grid is centred on, so nothing is ever cropped
 * and the empty sky in the scene box does not shrink the flowers.
 */
const SCENE_CENTER_COLUMN = Math.floor(SCENE_COLUMNS / 2)
const SCENE_CENTER_ROW = Math.floor(SCENE_ROWS / 2)
const FIT_COLUMNS =
  2 * Math.max(SCENE_CENTER_COLUMN - BOUQUET_BOUNDS.left, BOUQUET_BOUNDS.right - SCENE_CENTER_COLUMN) + 1
const FIT_ROWS = 2 * Math.max(SCENE_CENTER_ROW - BOUQUET_BOUNDS.top, BOUQUET_BOUNDS.bottom - SCENE_CENTER_ROW) + 1

/**
 * The dedication caption in App sits this many rows below the lowest stem
 * end. The stage publishes that spot and the moment the bouquet finishes on
 * the root element, so the caption stays anchored and in step with the
 * animation clock; index.css reads both.
 */
const CAPTION_ROWS_BELOW_STEM_ENDS = 3
const CAPTION_TOP_PROPERTY = '--caption-top'
const BOUQUET_FINISHED_ATTRIBUTE = 'data-bouquet-finished'

type FrameMeter = {
  recordFrame: (timestamp: number, drawMs: number) => void
  dispose: () => void
}

/**
 * Development only (`?fps`): a small readout of frames per second, the average
 * time spent drawing a frame and the slowest frame gap, so the animation can be
 * checked on a phone. Production builds drop it, because it is only reached
 * behind `import.meta.env.DEV`.
 */
function createFrameMeter(): FrameMeter {
  const readout = document.createElement('div')
  readout.setAttribute('aria-hidden', 'true')
  readout.style.cssText = [
    'position:fixed',
    'top:calc(8px + env(safe-area-inset-top))',
    'left:calc(8px + env(safe-area-inset-left))',
    'z-index:10',
    'padding:4px 7px',
    'border-radius:4px',
    'background:rgba(0,0,0,0.6)',
    'color:#b6f5a8',
    'font:500 11px/1.3 "JetBrains Mono Variable",ui-monospace,monospace',
    'pointer-events:none',
    'white-space:pre',
  ].join(';')
  readout.textContent = 'measuring'
  document.body.append(readout)

  let windowStart: number | null = null
  let previousTimestamp: number | null = null
  let frameCount = 0
  let drawMsTotal = 0
  let slowestGapMs = 0

  return {
    recordFrame(timestamp, drawMs) {
      if (windowStart === null) windowStart = timestamp
      if (previousTimestamp !== null) slowestGapMs = Math.max(slowestGapMs, timestamp - previousTimestamp)
      previousTimestamp = timestamp
      frameCount += 1
      drawMsTotal += drawMs
      const windowMs = timestamp - windowStart
      if (windowMs < FPS_REPORT_INTERVAL_MS) return
      const framesPerSecond = ((frameCount - 1) * 1000) / windowMs
      readout.textContent = `${framesPerSecond.toFixed(0)} fps\ndraw ${(drawMsTotal / frameCount).toFixed(1)} ms\nworst gap ${slowestGapMs.toFixed(0)} ms`
      windowStart = timestamp
      frameCount = 1
      drawMsTotal = 0
      slowestGapMs = 0
    },
    dispose() {
      readout.remove()
    },
  }
}

function shouldShowFrameMeter(): boolean {
  return new URLSearchParams(window.location.search).has(FPS_QUERY_FLAG)
}

export function AsciiStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [isRevealed, setIsRevealed] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const renderer = new CanvasGridRenderer(canvas)
    const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY)
    const frameMeter = import.meta.env.DEV && shouldShowFrameMeter() ? createFrameMeter() : null
    const rootElement = document.documentElement
    let grid = new Grid(FIT_COLUMNS, FIT_ROWS)
    let elapsedMs = 0
    let previousTimestamp: number | null = null
    let frameId = 0
    let revealFrameId = 0
    let isLoopRunning = false
    let isStarted = false
    let isDisposed = false
    let isFinishedMarked = false
    let fittedSize = ''

    const markFinishedOnce = () => {
      if (isFinishedMarked || (!reducedMotion.matches && elapsedMs < SCENE_FINISHED_MS)) return
      isFinishedMarked = true
      rootElement.setAttribute(BOUQUET_FINISHED_ATTRIBUTE, '')
    }

    const drawFrame = () => {
      grid.clear()
      drawScene(grid, reducedMotion.matches ? SCENE_FINISHED_MS : elapsedMs)
      renderer.render(grid)
      markFinishedOnce()
    }

    const publishCaptionTop = (canvasTop: number, layout: GridLayout) => {
      const sceneOrigin = sceneOriginFor(layout.columns, layout.rows)
      const captionRow = sceneOrigin.y + LOWEST_STEM_END_ROW + CAPTION_ROWS_BELOW_STEM_ENDS
      const captionTop = canvasTop + layout.offsetY + captionRow * layout.cellHeight
      rootElement.style.setProperty(CAPTION_TOP_PROPERTY, `${captionTop.toFixed(1)}px`)
    }

    // Resizing the canvas clears it and reallocates its backing store, so it only
    // happens when the size or pixel ratio really changed; the grid is reused otherwise.
    const applyLayout = () => {
      if (!isStarted) return
      const bounds = canvas.getBoundingClientRect()
      if (bounds.width === 0 || bounds.height === 0) return
      const pixelRatio = effectivePixelRatio(window.devicePixelRatio)
      const size = `${bounds.width}x${bounds.height}@${pixelRatio}`
      if (size !== fittedSize) {
        fittedSize = size
        const layout = renderer.fitToViewport({
          width: bounds.width,
          height: bounds.height,
          pixelRatio,
          minimumColumns: FIT_COLUMNS,
          minimumRows: FIT_ROWS,
          marginRatio: bounds.width < NARROW_SCREEN_MAXIMUM_WIDTH ? NARROW_SCREEN_MARGIN_RATIO : undefined,
        })
        if (layout.columns !== grid.columns || layout.rows !== grid.rows) {
          grid = new Grid(layout.columns, layout.rows)
        }
        publishCaptionTop(bounds.top, layout)
      }
      drawFrame()
    }

    // Every animation frame draws; time advances by the real frame step, capped so a stalled tab does not jump ahead.
    const tick = (timestamp: number) => {
      const frameStepMs = previousTimestamp === null ? 0 : timestamp - previousTimestamp
      previousTimestamp = timestamp
      elapsedMs += Math.min(MAXIMUM_FRAME_STEP_MS, Math.max(0, frameStepMs))
      if (frameMeter) {
        const drawStart = performance.now()
        drawFrame()
        frameMeter.recordFrame(timestamp, performance.now() - drawStart)
      } else {
        drawFrame()
      }
      frameId = requestAnimationFrame(tick)
    }

    const startLoop = () => {
      if (isLoopRunning) return
      isLoopRunning = true
      previousTimestamp = null
      frameId = requestAnimationFrame(tick)
    }

    const stopLoop = () => {
      if (!isLoopRunning) return
      isLoopRunning = false
      cancelAnimationFrame(frameId)
    }

    const syncLoop = () => {
      if (!isStarted) return
      const shouldAnimate = !reducedMotion.matches && document.visibilityState === 'visible'
      if (shouldAnimate) startLoop()
      else stopLoop()
    }

    const handleVisibilityChange = () => {
      // iOS can drop offscreen canvas contents while the page is hidden, so cached layers are rebuilt on return.
      if (document.visibilityState === 'visible') {
        renderer.refreshCaches()
        applyLayout()
      }
      syncLoop()
    }

    const handleReducedMotionChange = () => {
      syncLoop()
      applyLayout()
    }

    // The first frame waits for the bundled font, so the measured cell width is final and nothing jumps.
    let isFontLoaded = false
    const fontLoad = loadRendererFont().then(() => {
      isFontLoaded = true
    })
    const fontWait = new Promise<void>((resolve) => {
      window.setTimeout(resolve, FONT_WAIT_LIMIT_MS)
      void fontLoad.then(resolve)
    })

    const start = () => {
      if (isDisposed || isStarted) return
      isStarted = true
      if (reducedMotion.matches) elapsedMs = SCENE_FINISHED_MS
      applyLayout()
      syncLoop()
      // Reveal on the next frame, once the first drawn frame is on screen, so the fade starts from the dark page.
      revealFrameId = requestAnimationFrame(() => setIsRevealed(true))
      if (isFontLoaded) return
      void fontLoad.then(() => {
        if (isDisposed) return
        fittedSize = ''
        applyLayout()
      })
    }

    const resizeObserver = new ResizeObserver(applyLayout)
    resizeObserver.observe(canvas)
    window.addEventListener('resize', applyLayout)
    reducedMotion.addEventListener('change', handleReducedMotionChange)
    document.addEventListener('visibilitychange', handleVisibilityChange)
    void fontWait.then(start)

    return () => {
      isDisposed = true
      stopLoop()
      cancelAnimationFrame(revealFrameId)
      resizeObserver.disconnect()
      window.removeEventListener('resize', applyLayout)
      reducedMotion.removeEventListener('change', handleReducedMotionChange)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      frameMeter?.dispose()
      rootElement.removeAttribute(BOUQUET_FINISHED_ATTRIBUTE)
      rootElement.style.removeProperty(CAPTION_TOP_PROPERTY)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className={isRevealed ? 'ascii-stage is-revealed' : 'ascii-stage'}
      role="img"
      aria-label={BOUQUET_LABEL}
    />
  )
}
