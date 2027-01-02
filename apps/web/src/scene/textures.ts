import * as THREE from 'three'

/** Deterministic PRNG for repeatable procedural surface grain. */
function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

/** Industrial epoxy concrete texture for warehouse interior floors. */
export function createEpoxyFloorTexture(repeatX = 12, repeatY = 8): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.fillStyle = '#5c6b75'
  ctx.fillRect(0, 0, size, size)

  // Subtle concrete aggregate / trowel variation
  const rand = seeded(20261101)
  for (let i = 0; i < 4200; i += 1) {
    const x = rand() * size
    const y = rand() * size
    const r = 0.8 + rand() * 2.4
    const bright = rand() > 0.5
    ctx.fillStyle = bright ? 'rgba(220, 234, 244, 0.045)' : 'rgba(18, 28, 36, 0.055)'
    ctx.fillRect(x, y, r, r)
  }

  // Expansion joint grid (2x2 concrete slabs per tile)
  ctx.strokeStyle = 'rgba(20, 30, 38, 0.28)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(0, size / 2)
  ctx.lineTo(size, size / 2)
  ctx.moveTo(size / 2, 0)
  ctx.lineTo(size / 2, size)
  ctx.stroke()

  // Subtle light bevel beside joint
  ctx.strokeStyle = 'rgba(210, 228, 240, 0.08)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(0, size / 2 + 2)
  ctx.lineTo(size, size / 2 + 2)
  ctx.moveTo(size / 2 + 2, 0)
  ctx.lineTo(size / 2 + 2, size)
  ctx.stroke()

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeatX, repeatY)
  texture.anisotropy = 4
  return texture
}

/** Subtle paved yard asphalt/concrete texture for campus ground. */
export function createYardGroundTexture(repeatX = 28, repeatY = 20): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.fillStyle = '#25313a'
  ctx.fillRect(0, 0, size, size)

  const rand = seeded(20261207)
  for (let i = 0; i < 2400; i += 1) {
    const x = rand() * size
    const y = rand() * size
    const bright = rand() > 0.5
    ctx.fillStyle = bright ? 'rgba(180, 205, 220, 0.035)' : 'rgba(6, 12, 18, 0.06)'
    ctx.fillRect(x, y, 2, 2)
  }

  ctx.strokeStyle = 'rgba(120, 155, 175, 0.08)'
  ctx.lineWidth = 1
  ctx.strokeRect(0.5, 0.5, size - 1, size - 1)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(repeatX, repeatY)
  texture.anisotropy = 4
  return texture
}

/** Diagonal yellow/black safety stripe texture for dock loading edges. */
export function createHazardStripeTexture(repeatX = 24): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = 32
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  ctx.fillStyle = '#1b242c'
  ctx.fillRect(0, 0, size, 32)
  ctx.fillStyle = '#e8b948'
  for (let x = -32; x < size + 32; x += 32) {
    ctx.beginPath()
    ctx.moveTo(x, 32)
    ctx.lineTo(x + 16, 32)
    ctx.lineTo(x + 32, 0)
    ctx.lineTo(x + 16, 0)
    ctx.closePath()
    ctx.fill()
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.ClampToEdgeWrapping
  texture.repeat.set(repeatX, 1)
  return texture
}
