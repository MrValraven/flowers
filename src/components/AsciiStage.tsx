import { useEffect, useRef } from 'react'
import { Grid } from '../ascii/grid'
import { CanvasGridRenderer } from '../ascii/renderer'
import { SCENE_COLUMNS, SCENE_FINISHED_MS, SCENE_ROWS, drawScene } from '../ascii/scene'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'
const BOUQUET_LABEL = 'ASCII art bouquet of tulips in red, pink, yellow, orange, purple and white'
const MAXIMUM_FRAME_STEP_MS = 250
const REPLAY_KEYS = new Set(['Enter', ' '])

export function AsciiStage() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const renderer = new CanvasGridRenderer(canvas)
    const reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY)
    let grid = new Grid(SCENE_COLUMNS, SCENE_ROWS)
    let elapsedMs = 0
    let previousTimestamp: number | null = null
    let frameId = 0
    let isLoopRunning = false
    let fittedSize = ''

    const drawFrame = () => {
      grid.clear()
      drawScene(grid, reducedMotion.matches ? SCENE_FINISHED_MS : elapsedMs)
      renderer.render(grid)
    }

    // Resizing the canvas clears it and reallocates its backing store, so it only
    // happens when the size or pixel ratio really changed; the grid is reused otherwise.
    const applyLayout = () => {
      const bounds = canvas.getBoundingClientRect()
      if (bounds.width === 0 || bounds.height === 0) return
      const pixelRatio = window.devicePixelRatio || 1
      const size = `${bounds.width}x${bounds.height}@${pixelRatio}`
      if (size !== fittedSize) {
        fittedSize = size
        const layout = renderer.fitToViewport({
          width: bounds.width,
          height: bounds.height,
          pixelRatio,
          minimumColumns: SCENE_COLUMNS,
          minimumRows: SCENE_ROWS,
        })
        if (layout.columns !== grid.columns || layout.rows !== grid.rows) {
          grid = new Grid(layout.columns, layout.rows)
        }
      }
      drawFrame()
    }

    // Every animation frame draws; time advances by the real frame step, capped so a stalled tab does not jump ahead.
    const tick = (timestamp: number) => {
      const frameStepMs = previousTimestamp === null ? 0 : timestamp - previousTimestamp
      previousTimestamp = timestamp
      elapsedMs += Math.min(MAXIMUM_FRAME_STEP_MS, Math.max(0, frameStepMs))
      drawFrame()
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
      const shouldAnimate = !reducedMotion.matches && document.visibilityState === 'visible'
      if (shouldAnimate) startLoop()
      else stopLoop()
    }

    const handleReducedMotionChange = () => {
      syncLoop()
      applyLayout()
    }

    const replayIfFinished = () => {
      if (reducedMotion.matches || elapsedMs < SCENE_FINISHED_MS) return
      elapsedMs = 0
      previousTimestamp = null
      if (!isLoopRunning) drawFrame()
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!REPLAY_KEYS.has(event.key)) return
      event.preventDefault()
      if (event.repeat) return
      replayIfFinished()
    }

    const resizeObserver = new ResizeObserver(applyLayout)
    resizeObserver.observe(canvas)
    window.addEventListener('resize', applyLayout)
    reducedMotion.addEventListener('change', handleReducedMotionChange)
    document.addEventListener('visibilitychange', syncLoop)
    canvas.addEventListener('click', replayIfFinished)
    canvas.addEventListener('keydown', handleKeyDown)
    if (reducedMotion.matches) elapsedMs = SCENE_FINISHED_MS
    applyLayout()
    syncLoop()

    return () => {
      stopLoop()
      resizeObserver.disconnect()
      window.removeEventListener('resize', applyLayout)
      reducedMotion.removeEventListener('change', handleReducedMotionChange)
      document.removeEventListener('visibilitychange', syncLoop)
      canvas.removeEventListener('click', replayIfFinished)
      canvas.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  return <canvas ref={canvasRef} className="ascii-stage" role="img" tabIndex={0} aria-label={BOUQUET_LABEL} />
}
