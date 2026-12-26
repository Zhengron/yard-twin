import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'

function useLabelTexture(text: string, accent: string) {
  return useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 144
    const context = canvas.getContext('2d')
    if (!context) return null
    context.clearRect(0, 0, 384, 144)
    context.fillStyle = 'rgba(15,27,40,0.94)'
    context.fillRect(8, 20, 368, 104)
    context.strokeStyle = accent
    context.lineWidth = 3
    context.strokeRect(8, 20, 368, 104)
    context.fillStyle = '#f4efe4'
    context.font = '600 40px Microsoft YaHei, sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(text, 192, 72, 340)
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
