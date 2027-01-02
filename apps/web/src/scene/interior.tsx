import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { BinGeom, RackGeom, WarehouseGeom } from '@yard-twin/domain'
import { continuousDecks, packCargo } from './cargoLayout.ts'
import { Label } from './label.tsx'
import { useCartonParts } from './props.tsx'
import { createEpoxyFloorTexture, createHazardStripeTexture } from './textures.ts'

const POST = 0.08
const ZONE_COLOR = ['#3c5964', '#405662', '#555c61']

interface Block {
  x: number
  y: number
  z: number
  sx: number
  sy: number
  sz: number
}

interface Stamp {
  key: string
  x: number
  z: number
  w: number
  d: number
  color: string
  label?: string
  accent?: string
}

function deckHeight(bin: BinGeom) {
  return Math.min(0.08, bin.sy * 0.22)
}

function boundsOf(racks: RackGeom[]) {
  const minX = Math.min(...racks.map((rack) => rack.x - rack.sx / 2))
  const maxX = Math.max(...racks.map((rack) => rack.x + rack.sx / 2))
  const minZ = Math.min(...racks.map((rack) => rack.z - rack.sz / 2))
  const maxZ = Math.max(...racks.map((rack) => rack.z + rack.sz / 2))
  return { minX, maxX, minZ, maxZ }
}

export function interiorStamps(warehouse: WarehouseGeom, racks: RackGeom[]): Stamp[] {
  const mine = racks.filter((rack) => rack.warehouse === warehouse.code)
  const stamps: Stamp[] = []
  const zones = new Map<string, RackGeom[]>()
  for (const rack of mine) {
    const list = zones.get(rack.zone) ?? []
    list.push(rack)
    zones.set(rack.zone, list)
  }
  let zoneIndex = 0
  for (const [code, list] of zones) {
    const box = boundsOf(list)
    const name = warehouse.zones.find((zone) => zone.code === code)?.name ?? code
    stamps.push({
      key: `zone-${code}`,
      x: box.minX - 0.35,
      z: box.minZ - 0.35,
      w: box.maxX - box.minX + 0.7,
      d: box.maxZ - box.minZ + 0.7,
      color: ZONE_COLOR[zoneIndex % ZONE_COLOR.length] ?? '#3e5a4c',
      label: `存储 ${name}`,
      accent: '#7dbe9a',
    })
    zoneIndex += 1
    const aisles = new Map<string, RackGeom[]>()
    for (const rack of list) {
      const rows = aisles.get(rack.aisle) ?? []
      rows.push(rack)
      aisles.set(rack.aisle, rows)
    }
    const rows = [...aisles.values()].sort((left, right) => left[0]!.z - right[0]!.z)
    for (let index = 0; index < rows.length - 1; index += 1) {
      const northRow = rows[index]!
      const southRow = rows[index + 1]!
      const far = Math.max(...northRow.map((rack) => rack.z + rack.sz / 2))
      const near = Math.min(...southRow.map((rack) => rack.z - rack.sz / 2))
      if (near - far < 0.4) continue
      stamps.push({
        key: `aisle-${code}-${index}`,
        x: box.minX,
        z: far,
        w: box.maxX - box.minX,
        d: near - far,
        color: '#69716e',
        label: index === 0 ? '通道' : undefined,
        accent: '#e2c15a',
      })
    }
  }
  const southClear = warehouse.z + warehouse.d - (mine.length ? boundsOf(mine).maxZ : warehouse.z)
  if (southClear > 2.4) {
    stamps.push({
      key: 'dock-band',
      x: warehouse.x + 1,
      z: warehouse.z + warehouse.d - Math.min(3.6, southClear - 0.4),
      w: warehouse.w - 2,
      d: Math.min(3.2, southClear - 0.6),
      color: '#31475f',
      label: '月台',
      accent: '#8eb4d6',
    })
  }
  return stamps
}

function Blocks({
  items,
  color,
  roughness = 0.4,
  metalness = 0.24,
}: {
  items: Block[]
  color: string
  roughness?: number
  metalness?: number
}) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    const current = mesh.current
    if (!current) return
    const dummy = new THREE.Object3D()
    items.forEach((item, index) => {
      dummy.position.set(item.x, item.y, item.z)
      dummy.scale.set(item.sx, item.sy, item.sz)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      current.setMatrixAt(index, dummy.matrix)
    })
    current.instanceMatrix.needsUpdate = true
    invalidate()
  }, [items, invalidate])
  if (items.length === 0) return null
  return (
    <instancedMesh castShadow receiveShadow ref={mesh} frustumCulled={false} args={[undefined, undefined, items.length]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color={color} roughness={roughness} metalness={metalness} />
    </instancedMesh>
  )
}

export function RackFrames({ racks, bins }: { racks: RackGeom[]; bins: BinGeom[] }) {
  const decks = useMemo(() => continuousDecks(racks, bins), [racks, bins])
  const ties = useMemo(() => racks.flatMap(rack => [-1, 1].map(side => ({
    x: rack.x + side * (rack.sx - POST) / 2, y: rack.y + rack.sy / 2 - POST / 2,
    z: rack.z, sx: POST, sy: POST, sz: rack.sz,
  }))), [racks])
  const { posts, guards } = useMemo(() => {
    const postItems: Block[] = []
    const guardItems: Block[] = []
    for (const rack of racks) {
      const halfX = rack.sx / 2 - POST / 2
      const halfZ = rack.sz / 2 - POST / 2
      for (const sideX of [-1, 1]) {
        for (const sideZ of [-1, 1]) {
          guardItems.push({ x: rack.x + sideX * halfX, y: rack.y - rack.sy / 2 + 0.18,
            z: rack.z + sideZ * halfZ, sx: POST * 2, sy: 0.36, sz: POST * 2 })
          postItems.push({
            x: rack.x + sideX * halfX,
            y: rack.y,
            z: rack.z + sideZ * halfZ,
            sx: POST,
            sy: rack.sy,
            sz: POST,
          })
        }
      }
    }
    return { posts: postItems, guards: guardItems }
  }, [racks])
  const beams = useMemo(() => decks.flatMap(deck => [-1, 1].map(side => ({...deck, y: deck.y - 0.025, z: deck.z + side * (deck.sz / 2 + 0.029), sy: 0.12, sz: 0.06}))), [decks])
  return (
    <group>
      <Blocks items={ties} color="#265f91" roughness={0.34} metalness={0.42} />
      <Blocks items={posts} color="#1b4d7c" roughness={0.32} metalness={0.46} />
      <Blocks items={decks} color="#586e7f" roughness={0.48} metalness={0.32} />
      <Blocks items={beams} color="#f07829" roughness={0.34} metalness={0.28} />
      <Blocks items={guards} color="#efc04a" roughness={0.38} metalness={0.22} />
    </group>
  )
}

export function InteriorFloor({
  warehouse,
  racks,
  onClear,
}: {
  warehouse: WarehouseGeom
  racks: RackGeom[]
  onClear: () => void
}) {
  const floorTex = useMemo(
    () => createEpoxyFloorTexture(Math.max(6, Math.round(warehouse.w / 5)), Math.max(4, Math.round(warehouse.d / 5))),
    [warehouse.w, warehouse.d],
  )
  const hazardTex = useMemo(
    () => createHazardStripeTexture(Math.max(12, Math.round(warehouse.w * 0.8))),
    [warehouse.w],
  )
  useEffect(() => () => { floorTex?.dispose() }, [floorTex])
  useEffect(() => () => { hazardTex?.dispose() }, [hazardTex])

  const stamps = useMemo(() => interiorStamps(warehouse, racks), [warehouse, racks])
  const markings = useMemo(() => stamps.filter(s => s.key.startsWith('aisle')).flatMap(s => [
    ...[0.15, s.d - 0.15].map(offset => ({
      x: s.x + s.w / 2, y: 0.134, z: s.z + offset, sx: s.w, sy: 0.012, sz: 0.065,
    })),
    ...Array.from({ length: Math.floor(s.w / 2) }, (_, i) => ({
      x: s.x + 1 + i * 2, y: 0.134, z: s.z + s.d / 2, sx: 0.85, sy: 0.012, sz: 0.09,
    })),
  ]), [stamps])

  // Low architectural cutaway perimeter curb + structural steel columns on N/W/E walls
  const wallH = Math.min(2.1, warehouse.h * 0.24)
  const colCountX = Math.max(3, Math.floor(warehouse.w / 10))
  const colCountZ = Math.max(2, Math.floor(warehouse.d / 10))
  const wallColumns = useMemo(() => {
    const items: Block[] = []
    for (let i = 0; i <= colCountX; i += 1) {
      const cx = warehouse.x + (warehouse.w * i) / colCountX
      items.push({ x: cx, y: wallH / 2 + 0.08, z: warehouse.z + 0.14, sx: 0.24, sy: wallH, sz: 0.28 })
    }
    for (let i = 1; i < colCountZ; i += 1) {
      const cz = warehouse.z + (warehouse.d * i) / colCountZ
      items.push({ x: warehouse.x + 0.14, y: wallH / 2 + 0.08, z: cz, sx: 0.28, sy: wallH, sz: 0.24 })
      items.push({ x: warehouse.x + warehouse.w - 0.14, y: wallH / 2 + 0.08, z: cz, sx: 0.28, sy: wallH, sz: 0.24 })
    }
    return items
  }, [warehouse.x, warehouse.z, warehouse.w, warehouse.d, wallH, colCountX, colCountZ])

  return (
    <group>
      <mesh receiveShadow
        rotation-x={-Math.PI / 2}
        position={[warehouse.x + warehouse.w / 2, 0.08, warehouse.z + warehouse.d / 2]}
        onClick={onClear}
      >
        <planeGeometry args={[warehouse.w, warehouse.d]} />
        <meshStandardMaterial
          map={floorTex}
          color={floorTex ? '#c8d6df' : '#6c7c86'}
          roughness={0.56}
          metalness={0.14}
        />
      </mesh>
      {/* Low cutaway industrial perimeter walls (north, west, east) */}
      <mesh receiveShadow position={[warehouse.x + warehouse.w / 2, wallH / 2 + 0.08, warehouse.z + 0.08]}>
        <boxGeometry args={[warehouse.w, wallH, 0.16]} />
        <meshStandardMaterial color="#3c4d5b" roughness={0.62} metalness={0.28} />
      </mesh>
      <mesh receiveShadow position={[warehouse.x + 0.08, wallH / 2 + 0.08, warehouse.z + warehouse.d / 2]}>
        <boxGeometry args={[0.16, wallH, warehouse.d]} />
        <meshStandardMaterial color="#3c4d5b" roughness={0.62} metalness={0.28} />
      </mesh>
      <mesh receiveShadow position={[warehouse.x + warehouse.w - 0.08, wallH / 2 + 0.08, warehouse.z + warehouse.d / 2]}>
        <boxGeometry args={[0.16, wallH, warehouse.d]} />
        <meshStandardMaterial color="#3c4d5b" roughness={0.62} metalness={0.28} />
      </mesh>
      <Blocks items={wallColumns} color="#263848" roughness={0.36} metalness={0.52} />

      {/* South dock-edge hazard stripe */}
      {hazardTex ? (
        <mesh rotation-x={-Math.PI / 2} position={[warehouse.x + warehouse.w / 2, 0.132, warehouse.z + warehouse.d - 0.22]}>
          <planeGeometry args={[warehouse.w - 0.6, 0.26]} />
          <meshStandardMaterial map={hazardTex} roughness={0.6} metalness={0.08} />
        </mesh>
      ) : null}

      {stamps.map((stamp) => (
        <group key={stamp.key}>
          <mesh receiveShadow
            rotation-x={-Math.PI / 2}
            position={[stamp.x + stamp.w / 2, stamp.key.startsWith('aisle') ? 0.12 : 0.1, stamp.z + stamp.d / 2]}
            onClick={(event) => {
              event.stopPropagation()
              onClear()
            }}
          >
            <planeGeometry args={[stamp.w, stamp.d]} />
            <meshStandardMaterial
              color={stamp.color}
              roughness={stamp.key.startsWith('aisle') ? 0.52 : 0.64}
              metalness={0.1}
              transparent
              opacity={0.78}
            />
          </mesh>
          {stamp.label ? (
            <Label
              text={stamp.label}
              position={[stamp.x + stamp.w / 2, 1.5, stamp.z + Math.min(1.2, stamp.d / 2)]}
              scale={4.2}
              accent={stamp.accent}
            />
          ) : null}
        </group>
      ))}
      <Blocks items={markings} color="#efc66b" roughness={0.5} metalness={0.05} />
      <pointLight
        position={[warehouse.x + warehouse.w * 0.32, Math.max(4, warehouse.h - 1.2), warehouse.z + warehouse.d / 2]}
        intensity={16}
        distance={Math.max(warehouse.w, warehouse.d) * 1.3}
        decay={2}
        color="#f0f7ff"
      />
      <pointLight
        position={[warehouse.x + warehouse.w * 0.68, Math.max(4, warehouse.h - 1.2), warehouse.z + warehouse.d / 2]}
        intensity={16}
        distance={Math.max(warehouse.w, warehouse.d) * 1.3}
        decay={2}
        color="#fff6e8"
      />
    </group>
  )
}

export function Cartons({
  bins,
  hidden,
  onSelect,
}: {
  bins: BinGeom[]
  hidden: string[]
  onSelect: (code: string) => void
}) {
  const { geometry, material } = useCartonParts()
  const goods = useMemo(() => packCargo(bins, hidden), [bins, hidden])
  const tape = useMemo(() => goods.map(box => ({
    x: box.x, y: box.y + box.sy + 0.001, z: box.z,
    sx: Math.min(0.055, box.sx * 0.12), sy: 0.002, sz: box.sz * 0.995,
  })), [goods])
  const mesh = useRef<THREE.InstancedMesh>(null)
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    const current = mesh.current
    if (!current) return
    const dummy = new THREE.Object3D()
    goods.forEach((bin, index) => {
      dummy.position.set(bin.x, bin.y, bin.z)
      dummy.scale.set(bin.sx, bin.sy, bin.sz)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      current.setMatrixAt(index, dummy.matrix)
    })
    current.instanceMatrix.needsUpdate = true
    invalidate()
  }, [goods, invalidate])
  if (goods.length === 0) return null
  return (
    <group>
    <Blocks items={tape} color="#dbb77e" />
    <instancedMesh
      castShadow
      receiveShadow
      ref={mesh}
      frustumCulled={false}
      args={[geometry, material, goods.length]}
      onClick={(event) => {
        event.stopPropagation()
        const index = event.instanceId
        if (index == null) return
        const bin = goods[index]
        if (bin) onSelect(bin.code)
      }}
    />
    </group>
  )
}

export { deckHeight }
