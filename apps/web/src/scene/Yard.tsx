import { filterBins, type StatusFilter } from './statusFilter.ts'
import { AdaptiveDpr, Edges, Environment, Lightformer, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Suspense, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { BinGeom, DockGeom, Snapshot, WarehouseGeom } from '@yard-twin/domain'
import type { Selection } from '../selection.ts'
import { poseFor, zoomPose, type Pose, type ZoomLevel } from './goal.ts'
import type { ForkFrame } from '@yard-twin/domain'
import { Cartons, deckHeight, InteriorFloor, RackFrames } from './interior.tsx'
import { Label } from './label.tsx'
import { Conveyor, DockPallet, Forklift, YardCargoAccent, type ForkDrive } from './props.tsx'
import { createYardGroundTexture } from './textures.ts'

const STATUS_COLOR: Record<BinGeom['status'], string> = {
  empty: '#9aa6af',
  occupied: '#2ed3c6',
  reserved: '#f0b15a',
  locked: '#e15d4e',
}
const NO_HIDDEN: string[] = []
const PICK_COLOR = '#f2e15a'

interface Orbit {
  target: THREE.Vector3
  update: () => void
  enabled: boolean
}

function AnimationLoop({ active }: { active: boolean }) {
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => { if (active) invalidate() }, [active, invalidate])
  useFrame(() => { if (active) invalidate() })
  return null
}

function CameraRig({ pose }: { pose: Pose }) {
  const invalidate = useThree((state) => state.invalidate)
  const camera = useThree((state) => state.camera)
  const controls = useThree((state) => state.controls) as Orbit | null
  const dest = useRef(pose)
  dest.current = pose
  const fromPos = useRef(new THREE.Vector3())
  const fromTarget = useRef(new THREE.Vector3())
  const toPos = useRef(new THREE.Vector3())
  const toTarget = useRef(new THREE.Vector3())
  const started = useRef(0)
  const flying = useRef(false)

  useEffect(() => {
    const next = dest.current
    fromPos.current.copy(camera.position)
    fromTarget.current.copy(controls?.target ?? new THREE.Vector3(next.tx, next.ty, next.tz))
    toPos.current.set(next.px, next.py, next.pz)
    toTarget.current.set(next.tx, next.ty, next.tz)
    started.current = performance.now()
    flying.current = true
    invalidate()
    if (controls) controls.enabled = false
  }, [pose.key, camera, controls])

  useFrame(() => {
    if (!flying.current) return
    invalidate()
    const progress = Math.min(1, (performance.now() - started.current) / 1000)
    const eased = progress * progress * (3 - 2 * progress)
    camera.position.lerpVectors(fromPos.current, toPos.current, eased)
    if (controls) {
      controls.target.lerpVectors(fromTarget.current, toTarget.current, eased)
      controls.update()
      controls.enabled = progress >= 1
    }
    if (progress >= 1) flying.current = false
  })
  return null
}

function BinLayer({
  bins,
  color,
  onSelect,
}: {
  bins: BinGeom[]
  color: string
  onSelect: (code: string) => void
}) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const invalidate = useThree((state) => state.invalidate)
  useEffect(() => {
    const current = mesh.current
    if (!current) return
    const dummy = new THREE.Object3D()
    bins.forEach((bin, index) => {
      const deck = deckHeight(bin)
      dummy.position.set(bin.x, bin.y - bin.sy / 2 + deck + 0.008, bin.z + bin.sz / 2 - 0.04)
      dummy.scale.set(bin.sx, 0.016, 0.08)
      dummy.rotation.set(0, 0, 0)
      dummy.updateMatrix()
      current.setMatrixAt(index, dummy.matrix)
    })
    current.instanceMatrix.needsUpdate = true
    invalidate()
  }, [bins, invalidate])
  if (bins.length === 0) return null
  return (
    <instancedMesh
      ref={mesh}
      frustumCulled={false}
      args={[undefined, undefined, bins.length]}
      onClick={(event) => {
        event.stopPropagation()
        const index = event.instanceId
        if (index == null) return
        const bin = bins[index]
        if (bin) onSelect(bin.code)
      }}
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color={color} roughness={0.35} metalness={0.08} />
    </instancedMesh>
  )
}

function Bins({ bins, picks, onSelect }: { bins: BinGeom[]; picks: Set<string>; onSelect: (code: string) => void }) {
  const layers = useMemo(() => {
    const grouped: Record<string, BinGeom[]> = { empty: [], occupied: [], reserved: [], locked: [], pick: [] }
    for (const bin of bins) {
      if (picks.has(bin.code)) grouped.pick!.push(bin)
      else grouped[bin.status]!.push(bin)
    }
    return grouped
  }, [bins, picks])
  return (
    <group>
      <BinLayer bins={layers.empty ?? []} color={STATUS_COLOR.empty} onSelect={onSelect} />
      <BinLayer bins={layers.occupied ?? []} color={STATUS_COLOR.occupied} onSelect={onSelect} />
      <BinLayer bins={layers.reserved ?? []} color={STATUS_COLOR.reserved} onSelect={onSelect} />
      <BinLayer bins={layers.locked ?? []} color={STATUS_COLOR.locked} onSelect={onSelect} />
      <BinLayer bins={layers.pick ?? []} color={PICK_COLOR} onSelect={onSelect} />
    </group>
  )
}

function Building({
  warehouse,
  onSelect,
  onEnter,
}: {
  warehouse: WarehouseGeom
  onSelect: (code: string) => void
  onEnter: (code: string) => void
}) {
  const fill = warehouse
  return (
    <group>
      <mesh castShadow receiveShadow
        position={[fill.x + fill.w / 2, fill.h / 2, fill.z + fill.d / 2]}
        onClick={(event) => {
          event.stopPropagation()
          onSelect(fill.code)
        }}
        onDoubleClick={(event) => {
          event.stopPropagation()
          onEnter(fill.code)
        }}
      >
        <boxGeometry args={[fill.w, fill.h, fill.d]} />
        <meshStandardMaterial color="#8a9ca9" metalness={0.16} roughness={0.65} />
      </mesh>
      <mesh position={[fill.x + fill.w / 2, fill.h + 0.18, fill.z + fill.d / 2]}>
        <boxGeometry args={[fill.w + 0.8, 0.36, fill.d + 0.8]} />
        <meshStandardMaterial color="#9aabB6" metalness={0.2} roughness={0.5} />
      </mesh>
      {/* Repeated facade ribs and roof strips give scale without external textures. */}
      {Array.from({ length: Math.max(2, Math.floor(fill.w / 4)) }, (_, i) => (
        <mesh key={`rib-${i}`} position={[fill.x + 2 + i * 4, fill.h / 2, fill.z + fill.d + 0.04]} castShadow>
          <boxGeometry args={[0.12, fill.h, 0.12]} />
          <meshStandardMaterial color="#526b80" roughness={0.55} metalness={0.3} />
        </mesh>
      ))}
      {[0.28, 0.72].map((ratio) => (
        <mesh key={ratio} position={[fill.x + fill.w * ratio, fill.h + 0.39, fill.z + fill.d / 2]}>
          <boxGeometry args={[fill.w * 0.12, 0.05, fill.d * 0.78]} />
          <meshStandardMaterial color="#507888" metalness={0.45} roughness={0.3} />
        </mesh>
      ))}
      <Label text={`${fill.name} ${fill.code}`} position={[fill.x + fill.w / 2, fill.h + 3.4, fill.z + fill.d / 2]} />
    </group>
  )
}

function DockMesh({ dock, onSelect }: { dock: DockGeom; onSelect: (code: string) => void }) {
  const color = dock.status === 'free' ? '#2f5d52' : dock.status === 'reserved' ? '#d99a4e' : '#c67d34'
  return (
    <group>
      <mesh
        receiveShadow
        castShadow
        position={[dock.x + dock.w / 2, 0.25, dock.z + dock.d / 2]}
        onClick={(event) => {
          event.stopPropagation()
          onSelect(dock.code)
        }}
      >
        <boxGeometry args={[dock.w, 0.5, dock.d]} />
        <meshStandardMaterial color={color} roughness={0.55} metalness={0.18} />
      </mesh>
      {/* Steel dock leveler plate & rubber bumpers along north/south edges */}
      <mesh position={[dock.x + dock.w / 2, 0.515, dock.z + 0.55]}>
        <boxGeometry args={[dock.w * 0.42, 0.03, 0.9]} />
        <meshStandardMaterial color="#3c4c59" roughness={0.4} metalness={0.55} />
      </mesh>
      {[-0.36, 0.36].map((offset) => (
        <mesh key={offset} position={[dock.x + dock.w * (0.5 + offset), 0.34, dock.z + dock.d + 0.08]}>
          <boxGeometry args={[0.7, 0.36, 0.16]} />
          <meshStandardMaterial color="#1d252c" roughness={0.85} metalness={0.05} />
        </mesh>
      ))}
      <Label occlude text={dock.code} position={[dock.x + dock.w / 2, 2.4, dock.z + dock.d / 2]} scale={4.5} />
    </group>
  )
}

export function YardScene({
  snapshot,
  selection,
  interior,
  zoom,
  zoomTick,
  statusFilter,
  fork,
  onSelect,
  onEnter,
  onClear,
  onForkPhase,
  onForkHide,
  onForkDone,
}: {
  snapshot: Snapshot
  selection: Selection
  interior: string | null
  zoom: ZoomLevel | null
  zoomTick: number
  statusFilter: StatusFilter
  fork: { vehicleCode: string; frames: ForkFrame[]; startedAt: number; hidden: string[] } | null
  onSelect: (selection: Selection) => void
  onEnter: (code: string) => void
  onClear: () => void
  onForkPhase: ForkDrive['onPhase']
  onForkHide: ForkDrive['onHide']
  onForkDone: ForkDrive['onDone']
}) {
  const pose = (zoom ? zoomPose(snapshot, selection, interior, zoom, zoomTick) : null) ?? poseFor(snapshot, selection, interior)
  const picks = useMemo(() => new Set(snapshot.picks.map((pick) => pick.binCode)), [snapshot.picks])
  const visibleBins = useMemo(() => interior ? snapshot.bins.filter((bin) => bin.warehouse === interior) : [], [snapshot.bins, interior])
  const filteredBins = useMemo(() => filterBins(visibleBins, statusFilter, picks), [visibleBins, statusFilter, picks])
  const visibleRacks = useMemo(() => snapshot.racks.filter((rack) => rack.warehouse === interior), [snapshot.racks, interior])
  const binIndex = useMemo(() => new Map(snapshot.bins.map((bin) => [bin.code, bin])), [snapshot.bins])
  const openWarehouse = interior ? snapshot.warehouses.find((warehouse) => warehouse.code === interior) : undefined
  const selectedBin = selection.kind === 'bin' ? binIndex.get(selection.code) : undefined
  const selectedRack = selection.kind === 'rack' ? selection.code : ''
  const groundTex = useMemo(() => createYardGroundTexture(), [])
  useEffect(() => () => { groundTex?.dispose() }, [groundTex])

  return (
    <Canvas
      shadows
      frameloop="demand"
      dpr={[1, 1.5]}
      performance={{ min: 0.75, max: 1, debounce: 250 }}
      camera={{ position: [pose.px, pose.py, pose.pz], fov: 48, near: 0.1, far: 2000 }}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.08 }}
      onPointerMissed={onClear}
    >
      <color attach="background" args={['#0d1520']} />
      <fog attach="fog" args={['#0d1520', Math.max(320, snapshot.park.width), Math.max(980, snapshot.park.width * 4)]} />
      <Environment resolution={256} frames={1}>
        <Lightformer form="rect" intensity={2.2} color="#e8f4ff" position={[0, 12, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[26, 8, 1]} />
        <Lightformer form="rect" intensity={1.4} color="#fff2dc" position={[14, 7, 10]} rotation={[0, -Math.PI / 3, 0]} scale={[14, 5, 1]} />
        <Lightformer form="rect" intensity={1.1} color="#7ab8d8" position={[-14, 6, -10]} rotation={[0, Math.PI / 3, 0]} scale={[16, 6, 1]} />
        <Lightformer form="ring" intensity={0.6} color="#3a5163" position={[0, -6, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[30, 30, 1]} />
      </Environment>
      <hemisphereLight args={['#dff0fb', '#2a3742', 0.95]} />
      <ambientLight intensity={0.32} />
      <directionalLight position={[90, 140, 30]} intensity={2.35} color="#fff8ee" castShadow
        shadow-mapSize={[2048, 2048]} shadow-bias={-0.0003} shadow-normalBias={0.08}
        shadow-camera-left={-160} shadow-camera-right={160}
        shadow-camera-top={160} shadow-camera-bottom={-160} shadow-camera-far={450} />
      <directionalLight position={[-80, 65, -70]} intensity={0.55} color="#9bc8e8" />
      <AdaptiveDpr />
      <CameraRig pose={pose} />
      <AnimationLoop active={fork !== null} />
      <OrbitControls
        regress
        makeDefault
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI / 2.05}
        minDistance={1.2}
        maxDistance={Math.max(snapshot.park.width, snapshot.park.depth) * 1.7}
        zoomToCursor
      />

      <mesh receiveShadow
        rotation-x={-Math.PI / 2}
        position={[snapshot.park.width / 2, 0, snapshot.park.depth / 2]}
        onClick={onClear}
      >
        <planeGeometry args={[snapshot.park.width, snapshot.park.depth]} />
        <meshStandardMaterial
          map={groundTex}
          color={groundTex ? '#b5c7d4' : '#2a3843'}
          roughness={0.86}
          metalness={0.08}
        />
      </mesh>

      <gridHelper args={[Math.min(snapshot.park.width, snapshot.park.depth), 40, '#364d60', '#2b3e4e']}
        position={[snapshot.park.width / 2, 0.018, snapshot.park.depth / 2]} />
      {snapshot.roads.map((road) => (
        <mesh key={road.name} receiveShadow position={[road.x + road.w / 2, 0.05, road.z + road.d / 2]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[road.w, road.d]} />
          <meshStandardMaterial color="#313e49" roughness={0.84} metalness={0.06} />
        </mesh>
      ))}

      <group position={[snapshot.gate.x, 0, snapshot.gate.z]}>
        <mesh position={[1.2, snapshot.gate.h / 2, snapshot.gate.d / 2]}>
          <boxGeometry args={[1.4, snapshot.gate.h, 1.4]} />
          <meshStandardMaterial color="#c6a15a" />
        </mesh>
        <mesh position={[snapshot.gate.w - 1.2, snapshot.gate.h / 2, snapshot.gate.d / 2]}>
          <boxGeometry args={[1.4, snapshot.gate.h, 1.4]} />
          <meshStandardMaterial color="#c6a15a" />
        </mesh>
        <mesh position={[snapshot.gate.w / 2, snapshot.gate.h - 0.4, snapshot.gate.d / 2]}>
          <boxGeometry args={[snapshot.gate.w, 0.7, 1.2]} />
          <meshStandardMaterial color="#8d7340" />
        </mesh>
      </group>

      {snapshot.warehouses.map((warehouse) =>
        interior === warehouse.code ? (
          <InteriorFloor
            key={warehouse.code}
            warehouse={warehouse}
            racks={snapshot.racks}
            onClear={onClear}
          />
        ) : (
          <Building
            key={warehouse.code}
            warehouse={warehouse}
            onSelect={(code) => onSelect({ kind: 'warehouse', code })}
            onEnter={onEnter}
          />
        ),
      )}

      {interior ? (
        <RackFrames racks={visibleRacks} bins={visibleBins} />
      ) : null}
      {interior && selectedRack ? (
        snapshot.racks
          .filter((rack) => rack.code === selectedRack)
          .map((rack) => (
            <mesh key={rack.code} position={[rack.x, rack.y, rack.z]}>
              <boxGeometry args={[rack.sx * 1.04, rack.sy * 1.02, rack.sz * 1.04]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
              <Edges color="#75ffeb" lineWidth={2} depthTest={false} renderOrder={5} />
            </mesh>
          ))
      ) : null}

      <Bins bins={filteredBins} picks={picks} onSelect={(code) => onSelect({ kind: 'bin', code })} />
      <Suspense fallback={null}>
        <Cartons bins={filteredBins} hidden={fork?.hidden ?? NO_HIDDEN} onSelect={(code) => onSelect({ kind: 'bin', code })} />
        {openWarehouse ? (
          <Conveyor warehouse={openWarehouse} onSelect={(code) => onSelect({ kind: 'warehouse', code })} />
        ) : null}
        {snapshot.vehicles.map((vehicle) => (
          <Forklift
            key={vehicle.code}
            vehicle={vehicle}
            drive={
              fork && fork.vehicleCode === vehicle.code
                ? {
                    frames: fork.frames,
                    startedAt: fork.startedAt,
                    onPhase: onForkPhase,
                    onHide: onForkHide,
                    onDone: onForkDone,
                  }
                : null
            }
            onSelect={(code) => onSelect({ kind: 'vehicle', code })}
          />
        ))}
        {snapshot.docks.map((dock) => (
          <DockPallet key={`pallet-${dock.code}`} dock={dock} onSelect={(code) => onSelect({ kind: 'dock', code })} />
        ))}
      </Suspense>
      <YardCargoAccent docks={snapshot.docks} warehouse={openWarehouse} />

      {selectedBin ? (
        <mesh position={[selectedBin.x, selectedBin.y, selectedBin.z]}>
          <boxGeometry args={[selectedBin.sx * 1.12, selectedBin.sy * 1.12, selectedBin.sz * 1.12]} />
          <meshBasicMaterial color="#49f5e0" transparent opacity={0.1} depthWrite={false} />
          <Edges color="#75ffeb" lineWidth={2.2} depthTest={false} renderOrder={5} />
        </mesh>
      ) : null}

      {snapshot.picks.map((pick) => {
        const bin = binIndex.get(pick.binCode)
        if (!bin || bin.warehouse !== interior || !filteredBins.includes(bin)) return null
        return (
          <Label
            key={pick.binCode}
            text={String(pick.sequence)}
            position={[bin.x, bin.y + bin.sy + 0.8, bin.z]}
            scale={1.8}
            accent="#f2e15a"
          />
        )
      })}

      {snapshot.docks.map((dock) => (
        <DockMesh key={dock.code} dock={dock} onSelect={(code) => onSelect({ kind: 'dock', code })} />
      ))}


    </Canvas>
  )
}
