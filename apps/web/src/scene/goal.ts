import type { Snapshot } from '@yard-twin/domain'
import type { Selection } from '../selection.ts'

export interface Pose {
  key: string
  px: number
  py: number
  pz: number
  tx: number
  ty: number
  tz: number
}

const AZIMUTH = 0.62
const OVERLOOK_PITCH = 64
const OVERLOOK_AZIMUTH = 0.22

function orbit(key: string, x: number, y: number, z: number, horizontal: number, pitch = 35, azimuth = AZIMUTH): Pose {
  const height = horizontal * Math.tan((pitch * Math.PI) / 180)
  return {
    key,
    tx: x,
    ty: y,
    tz: z,
    px: x + Math.sin(azimuth) * horizontal,
    py: y + height,
    pz: z + Math.cos(azimuth) * horizontal,
  }
}

function overlook(key: string, racks: { x: number; z: number; sx: number; sz: number }[]): Pose | null {
  if (racks.length === 0) return null
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const rack of racks) {
    minX = Math.min(minX, rack.x - rack.sx / 2)
    maxX = Math.max(maxX, rack.x + rack.sx / 2)
    minZ = Math.min(minZ, rack.z - rack.sz / 2)
    maxZ = Math.max(maxZ, rack.z + rack.sz / 2)
  }
  const span = Math.max(maxX - minX, maxZ - minZ, 8)
  const pitch = (OVERLOOK_PITCH * Math.PI) / 180
  const halfFov = (48 * Math.PI) / 180 / 2
  const horizontal = (span * 1.52 * Math.sin(pitch) * Math.cos(pitch)) / (2 * Math.tan(halfFov))
  // 世界 +Z 是南。相机在货架中心南偏东、离地较高，朝北俯视整片货架。
  return orbit(key, (minX + maxX) / 2, 1.4, (minZ + maxZ) / 2, horizontal, OVERLOOK_PITCH, OVERLOOK_AZIMUTH)
}

export function poseFor(snapshot: Snapshot, selection: Selection, interior: string | null): Pose {
  if (selection.kind === 'bin') {
    const bin = snapshot.bins.find((item) => item.code === selection.code)
    if (bin) return orbit(`bin:${bin.code}`, bin.x, bin.y, bin.z, 14, 58)
  }
  if (selection.kind === 'rack') {
    const rack = snapshot.racks.find((item) => item.code === selection.code)
    if (rack) return orbit(`rack:${rack.code}`, rack.x, rack.y, rack.z, 16)
  }
  if (selection.kind === 'aisle') {
    const members = snapshot.bins.filter(
      (bin) => bin.warehouse === selection.warehouse && bin.zone === selection.zone && bin.aisle === selection.aisle,
    )
    if (members.length > 0) {
      const x = members.reduce((sum, bin) => sum + bin.x, 0) / members.length
      const z = members.reduce((sum, bin) => sum + bin.z, 0) / members.length
      return orbit(`aisle:${selection.warehouse}-${selection.zone}-${selection.aisle}`, x, 2, z, 24)
    }
  }
  if (selection.kind === 'dock') {
    const dock = snapshot.docks.find((item) => item.code === selection.code)
    if (dock) return orbit(`dock:${dock.code}`, dock.x + dock.w / 2, 0, dock.z + dock.d / 2, 22)
  }
  if (selection.kind === 'vehicle') {
    const vehicle = snapshot.vehicles.find((item) => item.code === selection.code)
    if (vehicle) return orbit(`vehicle:${vehicle.code}`, vehicle.x, 1, vehicle.z, 18)
  }
  if (selection.kind === 'order') {
    const order = snapshot.orders.find((item) => item.id === selection.id)
    const code = order?.lines[0]?.binCode
    const bin = code ? snapshot.bins.find((item) => item.code === code) : undefined
    if (bin) return orbit(`order:${selection.id}`, bin.x, bin.y, bin.z, 14, 58)
  }
  if (selection.kind === 'warehouse' && !interior) {
    const warehouse = snapshot.warehouses.find((item) => item.code === selection.code)
    if (warehouse) {
      return orbit(
        `warehouse:${warehouse.code}`,
        warehouse.x + warehouse.w / 2,
        2,
        warehouse.z + warehouse.d / 2,
        Math.max(warehouse.w, warehouse.d) * 1.45,
      )
    }
  }
  if (interior) {
    const racks = snapshot.racks.filter((rack) => rack.warehouse === interior)
    const above = overlook(`interior:${interior}`, racks)
    if (above) return above
  }
  return orbit('park', snapshot.park.width / 2, 0, snapshot.park.depth / 2, 188)
}

export type ZoomLevel = 'park' | 'warehouse' | 'zone' | 'aisle' | 'rack' | 'level' | 'bin'

export const ZOOM_LEVELS: { level: ZoomLevel; label: string }[] = [
  { level: 'park', label: '园区级' },
  { level: 'warehouse', label: '仓库级' },
  { level: 'zone', label: '库区级' },
  { level: 'aisle', label: '巷道级' },
  { level: 'rack', label: '货架级' },
  { level: 'level', label: '层级' },
  { level: 'bin', label: '货位级' },
]

function codeParts(code: string): string[] {
  return code.split('-')
}

function warehouseOf(selection: Selection): string | null {
  if (selection.kind === 'warehouse') return selection.code
  if (selection.kind === 'zone' || selection.kind === 'aisle') return selection.warehouse
  if (selection.kind === 'rack' || selection.kind === 'bin') return codeParts(selection.code)[1] ?? null
  return null
}

function zoneOf(selection: Selection): { warehouse: string; zone: string } | null {
  if (selection.kind === 'zone' || selection.kind === 'aisle') return { warehouse: selection.warehouse, zone: selection.zone }
  if (selection.kind === 'rack' || selection.kind === 'bin') {
    const parts = codeParts(selection.code)
    const warehouse = parts[1]
    const zone = parts[2]
    if (!warehouse || !zone) return null
    return { warehouse, zone }
  }
  return null
}

function aisleOf(selection: Selection): string | null {
  if (selection.kind === 'aisle') return selection.aisle
  if (selection.kind === 'rack' || selection.kind === 'bin') return codeParts(selection.code)[3] ?? null
  return null
}

function rackOf(selection: Selection): string | null {
  if (selection.kind === 'rack') return selection.code
  if (selection.kind === 'bin') {
    const parts = codeParts(selection.code)
    if (parts.length < 5) return null
    return parts.slice(0, 5).join('-')
  }
  return null
}

export function canZoom(selection: Selection, interior: string | null, zoom: ZoomLevel): boolean {
  if (zoom === 'park') return true
  if (!(warehouseOf(selection) ?? interior)) return false
  if (zoom === 'warehouse') return true
  if (!zoneOf(selection)) return false
  if (zoom === 'zone') return true
  if (zoom === 'aisle') return aisleOf(selection) != null
  if (zoom === 'rack' || zoom === 'level') return rackOf(selection) != null
  return selection.kind === 'bin'
}

function average(items: { x: number; z: number }[]): { x: number; z: number } {
  const x = items.reduce((sum, item) => sum + item.x, 0) / items.length
  const z = items.reduce((sum, item) => sum + item.z, 0) / items.length
  return { x, z }
}

function span(items: { x: number; z: number }[]): number {
  const xs = items.map((item) => item.x)
  const zs = items.map((item) => item.z)
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 4)
}

export function zoomPose(
  snapshot: Snapshot,
  selection: Selection,
  interior: string | null,
  zoom: ZoomLevel,
  tick: number,
): Pose | null {
  if (!canZoom(selection, interior, zoom)) return null
  if (zoom === 'park') {
    const horizontal = Math.max(snapshot.park.width, snapshot.park.depth) * 0.78
    return orbit(`zoom:park:${tick}`, snapshot.park.width / 2, 0, snapshot.park.depth / 2, horizontal, 35)
  }
  const warehouseCode = warehouseOf(selection) ?? interior
  const warehouse = snapshot.warehouses.find((item) => item.code === warehouseCode)
  if (!warehouse) return null
  if (zoom === 'warehouse') {
    if (interior === warehouse.code) {
      const above = overlook(`zoom:warehouse:${warehouse.code}:${tick}`, snapshot.racks.filter((rack) => rack.warehouse === warehouse.code))
      if (above) return above
    }
    return orbit(
      `zoom:warehouse:${warehouse.code}:${tick}`,
      warehouse.x + warehouse.w / 2,
      2,
      warehouse.z + warehouse.d / 2,
      Math.max(warehouse.w, warehouse.d) * 1.35,
      35,
    )
  }
  const zone = zoneOf(selection)
  if (!zone) return null
  const zoneBins = snapshot.bins.filter((bin) => bin.warehouse === zone.warehouse && bin.zone === zone.zone)
  if (zoneBins.length === 0) return null
  if (zoom === 'zone') {
    const center = average(zoneBins)
    return orbit(`zoom:zone:${zone.warehouse}-${zone.zone}:${tick}`, center.x, 2, center.z, span(zoneBins) * 0.85, 42)
  }
  const aisle = aisleOf(selection)
  if (!aisle) return null
  const aisleBins = zoneBins.filter((bin) => bin.aisle === aisle)
  if (aisleBins.length === 0) return null
  if (zoom === 'aisle') {
    const center = average(aisleBins)
    return orbit(`zoom:aisle:${zone.warehouse}-${zone.zone}-${aisle}:${tick}`, center.x, 1.6, center.z, Math.max(10, span(aisleBins) * 0.62), 48)
  }
  const rackCode = rackOf(selection)
  const rack = snapshot.racks.find((item) => item.code === rackCode)
  if (!rack) return null
  if (zoom === 'rack') {
    return orbit(`zoom:rack:${rack.code}:${tick}`, rack.x, rack.y, rack.z, Math.max(6, Math.max(rack.sx, rack.sy, rack.sz) * 2.8), 52)
  }
  if (zoom === 'level') {
    const bin = selection.kind === 'bin' ? snapshot.bins.find((item) => item.code === selection.code) : undefined
    const y = bin?.y ?? rack.y
    return orbit(`zoom:level:${rack.code}:${tick}`, rack.x, y, rack.z, Math.max(4, rack.sy * 0.9), 58)
  }
  if (selection.kind !== 'bin') return null
  const bin = snapshot.bins.find((item) => item.code === selection.code)
  if (!bin) return null
  return orbit(
    `zoom:bin:${bin.code}:${tick}`,
    bin.x,
    bin.y,
    bin.z,
    Math.min(3.4, Math.max(2.5, bin.sx * 1.45)),
    12,
    bin.depth === 1 ? Math.PI - 0.16 : 0.16,
  )
}
