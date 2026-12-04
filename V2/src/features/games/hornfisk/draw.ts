import {
  CAST_MAX_DISTANCE,
  HORNFISK_WORLD,
  SHOAL_HALF_WIDTH,
  inShoal,
  type HornfiskState,
} from './engine'

const SHORE_X = 40
const WATER_RIGHT = HORNFISK_WORLD.w - 12
const WATER_Y = 150
const SURFACE_Y = 120

function xOfDistance(meters: number): number {
  return SHORE_X + (meters / CAST_MAX_DISTANCE) * (WATER_RIGHT - SHORE_X)
}

export function drawHornfisk(
  ctx: CanvasRenderingContext2D,
  state: HornfiskState,
  dpr: number,
  now: number,
) {
  const { w, h } = HORNFISK_WORLD
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)

  ctx.fillStyle = '#1e3a4a'
  ctx.fillRect(0, 0, w, SURFACE_Y)
  ctx.fillStyle = '#134e6f'
  ctx.fillRect(0, SURFACE_Y, w, h - SURFACE_Y)
  ctx.fillStyle = '#0f3550'
  ctx.fillRect(0, WATER_Y + 60, w, h)

  // Stranden og stangen.
  ctx.fillStyle = '#c8b27a'
  ctx.beginPath()
  ctx.moveTo(0, SURFACE_Y - 8)
  ctx.lineTo(SHORE_X, SURFACE_Y + 6)
  ctx.lineTo(SHORE_X - 10, h)
  ctx.lineTo(0, h)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = '#78350f'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(14, SURFACE_Y - 6)
  ctx.lineTo(SHORE_X + 26, SURFACE_Y - 46)
  ctx.stroke()
  const tipX = SHORE_X + 26
  const tipY = SURFACE_Y - 46

  // Stimen: fiskene er ovale former, der blinker, når de er i nærheden.
  const shoalX = xOfDistance(state.shoalCenter)
  const shoalR = xOfDistance(SHOAL_HALF_WIDTH) - SHORE_X
  ctx.fillStyle = 'rgba(148, 197, 224, 0.28)'
  for (let i = 0; i < 7; i += 1) {
    const fx = shoalX + Math.sin(now / 900 + i * 1.7) * shoalR * 0.8
    const fy = WATER_Y + 12 + ((i * 23) % 70) + Math.sin(now / 700 + i) * 4
    ctx.beginPath()
    ctx.ellipse(fx, fy, 11, 3.2, 0, 0, Math.PI * 2)
    ctx.fill()
  }

  const lureVisible = state.phase !== 'cast' || !state.charging
  if (state.phase === 'cast' && state.charging) {
    // Kraftmåler.
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 1.5
    ctx.strokeRect(60, 40, 240, 14)
    ctx.fillStyle = '#22c55e'
    ctx.fillRect(61, 41, 238 * state.power, 12)
  }

  if (lureVisible && state.phase !== 'cast') {
    const lx = xOfDistance(state.lure)
    const twitch = state.phase === 'bite' ? Math.sin(now / 35) * 5 : 0
    const ly = WATER_Y + 30 + twitch
    ctx.strokeStyle = state.phase === 'drill' ? '#fde047' : '#e2e8f0'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(tipX, tipY)
    ctx.quadraticCurveTo((tipX + lx) / 2, SURFACE_Y - 20, lx, ly)
    ctx.stroke()
    ctx.fillStyle = inShoal(state) ? '#fbbf24' : '#f8fafc'
    ctx.beginPath()
    ctx.ellipse(lx, ly, 7, 3, 0, 0, Math.PI * 2)
    ctx.fill()
    if (state.phase === 'drill') {
      ctx.fillStyle = '#86efac'
      ctx.beginPath()
      ctx.ellipse(
        lx + 10,
        ly - 6 + Math.sin(now / 80) * 6,
        22,
        4,
        -0.5,
        0,
        Math.PI * 2,
      )
      ctx.fill()
    }
  }

  if (state.event) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)'
    ctx.fillRect(60, 270, 240, 30)
    ctx.fillStyle = state.event.kind === 'landed' ? '#86efac' : '#fca5a5'
    ctx.font = '14px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(state.event.text, w / 2, 290, 230)
  }
}
