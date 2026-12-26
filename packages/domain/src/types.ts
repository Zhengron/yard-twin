export type BinStatus = 'empty' | 'occupied' | 'reserved' | 'locked'
export type SkuKind = 'finished' | 'raw'
export type DockStatus = 'free' | 'occupied' | 'reserved'
export type VehicleStatus = 'transit' | 'docked' | 'left'
export type OrderType = 'inbound' | 'outbound' | 'move'
export type OrderStatus = 'pending' | 'reserved' | 'done' | 'cancelled'

export interface Sku {
  id: string
  name: string
  kind: SkuKind
}

export interface BinRecord {
  code: string
  warehouse: string
  zone: string
  aisle: string
  rack: string
  level: number
  depth: 1 | 2
  status: BinStatus
  skuId: string | null
  qty: number
  capacity: number
  inboundAt: string | null
}

export interface Rect {
  name: string
  x: number
  z: number
  w: number
  d: number
}

export interface WarehouseGeom {
  code: string
  name: string
  x: number
  z: number
  w: number
  d: number
  h: number
  zones: { code: string; name: string; aisles: string[] }[]
}

export interface RackGeom {
  code: string
  warehouse: string
  zone: string
  aisle: string
  rack: string
  x: number
  y: number
  z: number
  sx: number
  sy: number
  sz: number
}

export interface BinGeom extends BinRecord {
  x: number
  y: number
  z: number
  sx: number
  sy: number
  sz: number
}

export interface DockGeom {
  code: string
  name: string
  warehouse: string
  x: number
  z: number
  w: number
  d: number
  status: DockStatus
  hold: string | null
}

export interface VehicleGeom {
  code: string
  name: string
  status: VehicleStatus
  x: number
  z: number
  dock: string | null
}

export interface ZoneSpec {
  code: string
  name: string
  aisles: number
  racks: number
  levels: number
  originX: number
  originZ: number
  pitchX: number
  pitchZ: number
  bayX: number
  slotZ: number
  levelH: number
  baseY: number
}

export interface WarehouseSpec {
  code: string
  name: string
  x: number
  z: number
  w: number
  d: number
  h: number
  zones: ZoneSpec[]
}

export interface CampusSpec {
  park: { code: string; name: string; width: number; depth: number }
  binCapacity: number
  inventory: {
    targetCount: number
    seed: number
    qtyMin: number
    qtySpan: number
    epoch: string
  }
  locked: string[]
  warehouses: WarehouseSpec[]
  docks: {
    code: string
    name: string
    warehouse: string
    x: number
    z: number
    w: number
    d: number
    status: DockStatus
    hold: string | null
  }[]
  vehicles: {
    code: string
    name: string
    status: VehicleStatus
    x: number
    z: number
    dock: string | null
  }[]
  skus: Sku[]
  roads?: never
}

export interface ExpandedCampus {
  park: { code: string; name: string; width: number; depth: number }
  roads: Rect[]
  gate: { x: number; z: number; w: number; d: number; h: number }
  warehouses: WarehouseGeom[]
  racks: RackGeom[]
  bins: BinGeom[]
  docks: DockGeom[]
  vehicles: VehicleGeom[]
  skus: Sku[]
}

export interface OrderLineView {
  binCode: string
  qty: number
  pickSequence: number
  role: 'source' | 'target' | 'pick'
}

export interface OrderView {
  id: string
  type: OrderType
  status: OrderStatus
  skuId: string | null
  skuName: string | null
  qty: number
  dockCode: string | null
  sourceBin: string | null
  targetBin: string | null
  reason: string | null
  createdAt: string
  lines: OrderLineView[]
}

export interface PickMark {
  binCode: string
  sequence: number
  orderId: string
}

export interface Kpi {
  total: number
  occupied: number
  empty: number
  locked: number
  inboundToday: number
  outboundToday: number
  docksOccupied: number
}

export interface Snapshot {
  generatedAt: string
  park: ExpandedCampus['park']
  roads: Rect[]
  gate: ExpandedCampus['gate']
  warehouses: WarehouseGeom[]
  racks: RackGeom[]
  bins: BinGeom[]
  docks: DockGeom[]
  vehicles: VehicleGeom[]
  skus: Sku[]
  orders: OrderView[]
  picks: PickMark[]
  kpi: Kpi
}

export interface SearchHit {
  kind: 'bin' | 'rack' | 'warehouse' | 'sku'
  code: string
  label: string
  warehouse: string
}
