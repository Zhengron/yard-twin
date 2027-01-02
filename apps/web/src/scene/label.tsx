import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function useLabelTexture(text: string, accent: string) {
  return useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 416
    canvas.height = 144
    const context = canvas.getContext('2d')
    if (!context) return null
    context.clearRect(0, 0, 416, 144)

    // Soft glass pill with subtle top-to-bottom gradient
    const gradient = context.createLinearGradient(0, 18, 0, 126)
    gradient.addColorStop(0, 'rgba(18, 35, 52, 0.94)')
    gradient.addColorStop(1, 'rgba(9, 19, 30, 0.96)')
    context.save()
    context.shadowColor = 'rgba(0, 0, 0, 0.55)'
    context.shadowBlur = 14
    context.shadowOffsetY = 4
    roundedRect(context, 14, 20, 388, 102, 22)
    context.fillStyle = gradient
    context.fill()
    context.restore()

    // Crisp hairline border + accent indicator bar
    roundedRect(context, 14, 20, 388, 102, 22)
    context.strokeStyle = accent
    context.lineWidth = 3
    context.stroke()

    roundedRect(context, 28, 42, 8, 58, 4)
    context.fillStyle = accent
    context.fill()

    context.fillStyle = '#f2f9fc'
    context.font = '600 40px "Segoe UI", "Microsoft YaHei", sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(text, 214, 72, 332)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }, [text, accent])
}

export function Label({
  text,
  position,
  scale = 8,
  occlude = false,
  accent = '#c6a15a',
}: {
  text: string
  position: [number, number, number]
  scale?: number
  occlude?: boolean
  accent?: string
}) {
  const sprite = useRef<THREE.Sprite>(null)
  const worldPosition = useMemo(() => new THREE.Vector3(), [])
  useFrame(({ camera, size }) => {
    if (!sprite.current || !(camera instanceof THREE.PerspectiveCamera)) return
    sprite.current.getWorldPosition(worldPosition)
    const distance = camera.position.distanceTo(worldPosition)
    const unitsPerPixel = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / size.height
    const width = Math.min(scale, unitsPerPixel * 150)
    sprite.current.scale.set(width, width * 0.38, 1)
  })
  const texture = useLabelTexture(text, accent)
  useEffect(() => () => { texture?.dispose() }, [texture])
  if (!texture) return null
  return (
    <sprite ref={sprite} position={position} scale={[scale, scale * 0.38, 1]} raycast={() => null}>
      <spriteMaterial map={texture} transparent depthTest={occlude} depthWrite={false} toneMapped={false} />
    </sprite>
  )
}
