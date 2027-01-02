import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import type { DockGeom, ForkFrame, ForkMotion, VehicleGeom, WarehouseGeom } from '@yard-twin/domain'
import { sampleForklift, yawForNosePlusZ } from '@yard-twin/domain'

export const PROP = {
  forklift: '/props/vehicle_forklift_orange_a01.glb',
  pallet: '/props/pallet_a01.glb',
  carton: '/props/box_cardboard_a01.glb',
  conveyor: '/props/conveyor_belt_a35.glb',
} as const

/** Polyfork dock/aisle accents only — does not replace SimReady forklift/shelf cartons. */
export const POLYFORK = {
  timberCrate: '/polyfork/timber-crate-ba0739.glb',
  freightCrate: '/polyfork/freight-crate-and-sack-f49cbb.glb',
  materialPallet: '/polyfork/material-pallet-6af263.glb',
} as const

useGLTF.preload(PROP.forklift, false, true)
useGLTF.preload(PROP.pallet, false, true)
useGLTF.preload(PROP.carton, false, true)
useGLTF.preload(PROP.conveyor, false, true)

let polyforkProbe: Promise<boolean> | null = null

async function isGlbAvailable(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: 'HEAD' })
    if (!response.ok) return false
    const contentType = response.headers.get('content-type') ?? ''
    return !contentType.includes('text/html')
  } catch {
    return false
  }
}

function checkPolyforkAvailable(): Promise<boolean> {
  if (!polyforkProbe) {
    polyforkProbe = Promise.all(Object.values(POLYFORK).map(isGlbAvailable)).then((results) =>
      results.every(Boolean),
    )
  }
  return polyforkProbe
}

class OptionalPropBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    return this.state.failed ? null : this.props.children
  }
}

function prepare(source: THREE.Object3D, span: number, maxHeight: number, lockYaw = false) {
  const root = source.clone(true)
  root.position.set(0, 0, 0)
  root.rotation.set(0, 0, 0)
  root.scale.set(1, 1, 1)
  root.updateMatrixWorld(true)
  let box = new THREE.Box3().setFromObject(root)
  const size = box.getSize(new THREE.Vector3())
  const horizontal = Math.max(size.x, size.z)
  const yaw = !lockYaw && size.z > size.x ? Math.PI / 2 : 0
  const scale = horizontal > 0.05 && horizontal < 30
    ? Math.min(span / horizontal, maxHeight / Math.max(size.y, 0.05), 2.5)
    : 1
  root.scale.setScalar(scale)
  root.userData.fitScale = scale
  root.rotation.y = yaw
  root.updateMatrixWorld(true)
  box = new THREE.Box3().setFromObject(root)
  root.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2)
  return root
}

export function useCartonParts() {
  const gltf = useGLTF(PROP.carton, false, true)
  return useMemo(() => {
    gltf.scene.updateMatrixWorld(true)
    const meshes: THREE.Mesh[] = []
    gltf.scene.traverse((node) => {
      const candidate = node as THREE.Mesh
      if (candidate.isMesh) meshes.push(candidate)
    })
    const source = meshes[0]
    const geometry = source ? source.geometry.clone() : new THREE.BoxGeometry(1, 1, 1)
    if (source) geometry.applyMatrix4(source.matrixWorld)
    geometry.computeBoundingBox()
    const bounds = geometry.boundingBox ?? new THREE.Box3(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5))
    const size = bounds.getSize(new THREE.Vector3())
    const center = bounds.getCenter(new THREE.Vector3())
    geometry.translate(-center.x, -bounds.min.y, -center.z)
    geometry.scale(1 / Math.max(size.x, 0.001), 1 / Math.max(size.y, 0.001), 1 / Math.max(size.z, 0.001))
    const raw = source?.material
    const material = Array.isArray(raw) ? raw[0] : raw
    return { geometry, material: material ?? new THREE.MeshStandardMaterial({ color: '#c4a074' }) }
  }, [gltf])
}

export interface ForkDrive {
  frames: ForkFrame[]
  startedAt: number
  onPhase: (motion: ForkMotion) => void
  onHide: (codes: string[]) => void
  onDone: () => void
}

export function Forklift({
  vehicle,
  drive,
  onSelect,
}: {
  vehicle: VehicleGeom
  drive: ForkDrive | null
  onSelect: (code: string) => void
}) {
  const gltf = useGLTF(PROP.forklift, false, true)
  const cartonParts = useCartonParts()
  const fitted = useMemo(() => {
    const root = prepare(gltf.scene, 2.2, 2.2, true)
    const found: { node: THREE.Object3D | null } = { node: null }
    root.traverse((node) => {
      if (node.name === 'sm_fork_a01_obj_00') found.node = node
    })
    const fork = found.node
    const scale = typeof root.userData.fitScale === 'number' ? root.userData.fitScale : 1
    return { root, fork, rest: fork ? fork.position.clone() : new THREE.Vector3(), scale }
  }, [gltf])
  const group = useRef<THREE.Group>(null)
  const carton = useRef<THREE.Mesh>(null)
  const prev = useRef(new THREE.Vector3(vehicle.x, 0, vehicle.z))
  const phase = useRef('')
  const hideKey = useRef('')
  const done = useRef(false)
  useEffect(() => {
    phase.current = ''
    hideKey.current = ''
    done.current = false
    prev.current.set(vehicle.x, 0, vehicle.z)
  }, [drive?.startedAt, vehicle.x, vehicle.z])
  useFrame(() => {
    const node = group.current
    if (!node) return
    if (!drive) {
      node.position.set(vehicle.x, 0, vehicle.z)
      // 月台在仓南侧，靠台时车头朝北（世界 −Z）。在途演示车停在环路上，车头朝东。
      node.rotation.y = vehicle.status === 'docked' ? yawForNosePlusZ(0, -1) : yawForNosePlusZ(1, 0)
      if (fitted.fork) fitted.fork.position.copy(fitted.rest)
      if (carton.current) carton.current.visible = false
      return
    }
    const elapsed = (performance.now() - drive.startedAt) / 1000
    const sample = sampleForklift(drive.frames, elapsed)
    const dx = sample.x - prev.current.x
    const dz = sample.z - prev.current.z
    node.position.set(sample.x, 0, sample.z)
    if (dx * dx + dz * dz > 0.0004) node.rotation.y = yawForNosePlusZ(dx, dz)
    prev.current.set(sample.x, 0, sample.z)
    if (fitted.fork) {
      fitted.fork.position.copy(fitted.rest)
      fitted.fork.position.y += sample.lift / fitted.scale
    }
    if (carton.current) {
      const show = Boolean(sample.binCode && (sample.carry || sample.motion === 'pick' || sample.motion === 'place'))
      carton.current.visible = show
      carton.current.position.set(sample.cartonX, sample.cartonY, sample.cartonZ)
    }
    if (sample.motion !== phase.current) {
      phase.current = sample.motion
      drive.onPhase(sample.motion)
    }
    const key = sample.hide.join('|')
    if (key !== hideKey.current) {
      hideKey.current = key
      drive.onHide(sample.hide)
    }
    const duration = drive.frames[drive.frames.length - 1]?.t ?? 0
    if (elapsed >= duration && !done.current) {
      done.current = true
      drive.onDone()
    }
  })
  const yaw = vehicle.status === 'docked' ? yawForNosePlusZ(0, -1) : yawForNosePlusZ(1, 0)
  return (
    <group>
      <group
        ref={group}
        position={[vehicle.x, 0, vehicle.z]}
        rotation={[0, yaw, 0]}
        onClick={(event) => {
          event.stopPropagation()
          onSelect(vehicle.code)
        }}
      >
        <primitive object={fitted.root} />
      </group>
      <mesh ref={carton} visible={false} geometry={cartonParts.geometry} material={cartonParts.material} scale={[0.72, 0.42, 0.55]} />
    </group>
  )
}

export function DockPallet({ dock, onSelect }: { dock: DockGeom; onSelect: (code: string) => void }) {
  const gltf = useGLTF(PROP.pallet, false, true)
  const object = useMemo(() => prepare(gltf.scene, 1.2, 0.35), [gltf])
  if (dock.status === 'free') return null
  return (
    <group
      position={[dock.x + dock.w / 2, 0.5, dock.z + dock.d / 2]}
      onClick={(event) => {
        event.stopPropagation()
        onSelect(dock.code)
      }}
    >
      <primitive object={object} />
    </group>
  )
}

export function Conveyor({
  warehouse,
  onSelect,
}: {
  warehouse: WarehouseGeom
  onSelect: (code: string) => void
}) {
  const gltf = useGLTF(PROP.conveyor, false, true)
  const segments = useMemo(
    () => [0, 1, 2, 3].map(() => prepare(gltf.scene, 2.4, 1.7)),
    [gltf],
  )
  return (
    <group
      position={[warehouse.x + warehouse.w * 0.58, 0, warehouse.z + warehouse.d - 2.2]}
      onClick={(event) => {
        event.stopPropagation()
        onSelect(warehouse.code)
      }}
    >
      {segments.map((object, index) => (
        <group key={index} position={[(index - 1.5) * 1.35, 0, 0]}>
          <primitive object={object} />
        </group>
      ))}
    </group>
  )
}


type AccentPose = { x: number; z: number; yaw: number; kind: 'timber' | 'freight' | 'pallet' | 'pallet-timber' }

function accentPoses(docks: DockGeom[], warehouse?: WarehouseGeom): AccentPose[] {
  const poses: AccentPose[] = []
  for (const dock of docks) {
    // Yard side of apron — south of dock, clear of forklift rest pose on apron center.
    poses.push({ x: dock.x + 1.4, z: dock.z + dock.d + 0.85, yaw: 0.18, kind: 'pallet-timber' })
    poses.push({ x: dock.x + dock.w - 1.5, z: dock.z + dock.d + 0.9, yaw: -0.35, kind: 'freight' })
  }
  if (warehouse) {
    const south = warehouse.z + warehouse.d - 1.35
    // South-channel wall edges only — stay out of rack aisles and conveyor mid-span.
    poses.push({ x: warehouse.x + 2.2, z: south, yaw: 0.12, kind: 'pallet-timber' })
    poses.push({ x: warehouse.x + warehouse.w - 2.6, z: south, yaw: -0.4, kind: 'freight' })
    poses.push({ x: warehouse.x + warehouse.w * 0.28, z: south, yaw: 0.55, kind: 'pallet' })
  }
  return poses
}

function YardCargoAccentModels({
  docks,
  warehouse,
}: {
  docks: DockGeom[]
  warehouse?: WarehouseGeom
}) {
  const timberGltf = useGLTF(POLYFORK.timberCrate, false, true)
  const freightGltf = useGLTF(POLYFORK.freightCrate, false, true)
  const palletGltf = useGLTF(POLYFORK.materialPallet, false, true)
  const timber = useMemo(() => prepare(timberGltf.scene, 0.72, 0.55), [timberGltf])
  const freight = useMemo(() => prepare(freightGltf.scene, 1.05, 0.95), [freightGltf])
  const pallet = useMemo(() => prepare(palletGltf.scene, 1.15, 0.22), [palletGltf])
  const poses = useMemo(() => accentPoses(docks, warehouse), [docks, warehouse])
  const nodes = useMemo(
    () =>
      poses.map((pose) => {
        if (pose.kind === 'pallet') return { pose, object: pallet.clone(true) }
        if (pose.kind === 'freight') return { pose, object: freight.clone(true) }
        if (pose.kind === 'timber') return { pose, object: timber.clone(true) }
        const stack = new THREE.Group()
        stack.add(pallet.clone(true))
        const crate = timber.clone(true)
        crate.position.y = 0.16
        stack.add(crate)
        return { pose, object: stack }
      }),
    [poses, timber, freight, pallet],
  )
  return (
    <group>
      {nodes.map((node, index) => (
        <group key={`pf-${index}`} position={[node.pose.x, 0, node.pose.z]} rotation={[0, node.pose.yaw, 0]}>
          <primitive object={node.object} />
        </group>
      ))}
    </group>
  )
}

/** Sparse Polyfork crates/pallets by docks and south channel. Optional decorative accents. */
export function YardCargoAccent({
  docks,
  warehouse,
}: {
  docks: DockGeom[]
  warehouse?: WarehouseGeom
}) {
  const [available, setAvailable] = useState(false)
  useEffect(() => {
    let active = true
    void checkPolyforkAvailable().then((ok) => {
      if (active) setAvailable(ok)
    })
    return () => {
      active = false
    }
  }, [])
  if (!available) return null
  return (
    <OptionalPropBoundary>
      <Suspense fallback={null}>
        <YardCargoAccentModels docks={docks} warehouse={warehouse} />
      </Suspense>
    </OptionalPropBoundary>
  )
}

