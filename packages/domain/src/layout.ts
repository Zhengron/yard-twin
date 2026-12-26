import type {
  BinGeom,
  CampusSpec,
  DockStatus,
  ExpandedCampus,
  RackGeom,
  SkuKind,
  VehicleStatus,
  ZoneSpec,
} from './types.ts'
import { formatBin, pad2, type BinParts } from './location.ts'

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state |= 0
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readString(source: Record<string, unknown>, key: string): string {
  const value = source[key]
  assert(typeof value === 'string' && value.length > 0, `种子数据缺少 ${key}`)
  return value
}

function readNumber(source: Record<string, unknown>, key: string): number {
  const value = source[key]
  assert(typeof value === 'number' && Number.isFinite(value), `种子数据 ${key} 不是数字`)
  return value
}

function parseZone(value: unknown): ZoneSpec {
  assert(isRecord(value), '库区种子数据无效')
  return {
    code: readString(value, 'code'),
    name: readString(value, 'name'),
    aisles: readNumber(value, 'aisles'),
    racks: readNumber(value, 'racks'),
    levels: readNumber(value, 'levels'),
    originX: readNumber(value, 'originX'),
    originZ: readNumber(value, 'originZ'),
    pitchX: readNumber(value, 'pitchX'),
    pitchZ: readNumber(value, 'pitchZ'),
    bayX: readNumber(value, 'bayX'),
    slotZ: readNumber(value, 'slotZ'),
    levelH: readNumber(value, 'levelH'),
    baseY: readNumber(value, 'baseY'),
  }
}

export function parseSpec(input: unknown): CampusSpec {
  assert(isRecord(input), '种子数据不是对象')
  assert(isRecord(input.park), '园区种子数据无效')
  assert(isRecord(input.inventory), '库存种子数据无效')
  assert(Array.isArray(input.locked), '锁定货位列表无效')
  assert(Array.isArray(input.warehouses), '仓库列表无效')
  assert(Array.isArray(input.docks), '月台列表无效')
  assert(Array.isArray(input.vehicles), '车辆列表无效')
  assert(Array.isArray(input.skus), '物料列表无效')
  const park = input.park
  const inventory = input.inventory
  return {
    park: {
      code: readString(park, 'code'),
      name: readString(park, 'name'),
      width: readNumber(park, 'width'),
      depth: readNumber(park, 'depth'),
    },
    binCapacity: readNumber(input, 'binCapacity'),
    inventory: {
      targetCount: readNumber(inventory, 'targetCount'),
      seed: readNumber(inventory, 'seed'),
      qtyMin: readNumber(inventory, 'qtyMin'),
      qtySpan: readNumber(inventory, 'qtySpan'),
      epoch: readString(inventory, 'epoch'),
    },
    locked: input.locked.map((item) => {
      assert(typeof item === 'string', '锁定货位编号无效')
      return item
    }),
    warehouses: input.warehouses.map((warehouse) => {
      assert(isRecord(warehouse), '仓库种子数据无效')
      assert(Array.isArray(warehouse.zones), '库区列表无效')
      return {
        code: readString(warehouse, 'code'),
        name: readString(warehouse, 'name'),
        x: readNumber(warehouse, 'x'),
        z: readNumber(warehouse, 'z'),
        w: readNumber(warehouse, 'w'),
        d: readNumber(warehouse, 'd'),
        h: readNumber(warehouse, 'h'),
        zones: warehouse.zones.map(parseZone),
      }
    }),
    docks: input.docks.map((dock) => {
      assert(isRecord(dock), '月台种子数据无效')
      const status = readString(dock, 'status') as DockStatus
      assert(status === 'free' || status === 'occupied' || status === 'reserved', '月台状态无效')
      return {
        code: readString(dock, 'code'),
        name: readString(dock, 'name'),
        warehouse: readString(dock, 'warehouse'),
        x: readNumber(dock, 'x'),
        z: readNumber(dock, 'z'),
        w: readNumber(dock, 'w'),
        d: readNumber(dock, 'd'),
        status,
        hold: dock.hold === null ? null : readString(dock, 'hold'),
      }
    }),
    vehicles: input.vehicles.map((vehicle) => {
      assert(isRecord(vehicle), '车辆种子数据无效')
      const status = readString(vehicle, 'status') as VehicleStatus
      assert(status === 'transit' || status === 'docked' || status === 'left', '车辆状态无效')
      return {
        code: readString(vehicle, 'code'),
        name: readString(vehicle, 'name'),
        status,
        x: readNumber(vehicle, 'x'),
        z: readNumber(vehicle, 'z'),
        dock: vehicle.dock === null ? null : readString(vehicle, 'dock'),
      }
    }),
    skus: input.skus.map((sku) => {
      assert(isRecord(sku), '物料种子数据无效')
      const kind = readString(sku, 'kind') as SkuKind
      assert(kind === 'finished' || kind === 'raw', '物料类型无效')
      return { id: readString(sku, 'id'), name: readString(sku, 'name'), kind }
    }),
  }
}

function stockBins(spec: CampusSpec, bins: BinGeom[]): void {
  const locked = new Set(spec.locked)
  for (const bin of bins) {
    if (!locked.has(bin.code)) continue
    bin.status = 'locked'
    bin.skuId = null
    bin.qty = 0
    bin.inboundAt = null
  }
  const eligible = bins.filter((bin) => bin.status !== 'locked')
  const target = spec.inventory.targetCount
  assert(eligible.length >= target, '可存货位少于种子库存数量')
  const used = new Set<number>()
  const stride = eligible.length / target
  const epoch = Date.parse(spec.inventory.epoch)
  assert(Number.isFinite(epoch), '库存起始时间无效')
  for (let index = 0; index < target; index += 1) {
    let cursor = Math.min(eligible.length - 1, Math.floor(index * stride))
    while (used.has(cursor)) cursor += 1
    assert(cursor < eligible.length, '种子库存取样重叠')
    used.add(cursor)
    const bin = eligible[cursor]!
    const pool = spec.skus.filter((sku) => {
      if (bin.warehouse === 'WH01') return sku.kind === 'finished'
      if (bin.warehouse === 'WH02') return sku.kind === 'raw'
      return false
    })
    assert(pool.length > 0, `${bin.warehouse} 没有可放的物料`)
    const sku = pool[index % pool.length]!
    const roll = mulberry32(spec.inventory.seed + index * 97)()
    bin.skuId = sku.id
    bin.qty = spec.inventory.qtyMin + Math.floor(roll * spec.inventory.qtySpan)
    bin.status = 'occupied'
    bin.inboundAt = new Date(epoch + index * 3_600_000).toISOString()
    assert(bin.qty > 0 && bin.qty <= bin.capacity, '种子件数超出货位容量')
  }
}

export function expandCampus(spec: CampusSpec): ExpandedCampus {
  const racks: RackGeom[] = []
  const bins: BinGeom[] = []
  const warehouses = spec.warehouses.map((warehouse) => {
    const zones = warehouse.zones.map((zone) => {
      const aisleNames: string[] = []
      for (let aisle = 1; aisle <= zone.aisles; aisle += 1) {
        const aisleCode = pad2(aisle)
        aisleNames.push(aisleCode)
        for (let rack = 1; rack <= zone.racks; rack += 1) {
          const rackCode = pad2(rack)
          const minX = warehouse.x + zone.originX + (rack - 1) * zone.pitchX
          const minZ = warehouse.z + zone.originZ + (aisle - 1) * zone.pitchZ
          const sx = zone.bayX
          const sy = zone.levels * zone.levelH
          const sz = zone.slotZ * 2
          const partsBase = {
            park: spec.park.code,
            warehouse: warehouse.code,
            zone: zone.code,
            aisle: aisleCode,
            rack: rackCode,
          }
          racks.push({
            code: `${partsBase.park}-${partsBase.warehouse}-${partsBase.zone}-${partsBase.aisle}-${partsBase.rack}`,
            warehouse: warehouse.code,
            zone: zone.code,
            aisle: aisleCode,
            rack: rackCode,
            x: minX + sx / 2,
            y: zone.baseY + sy / 2,
            z: minZ + sz / 2,
            sx,
            sy,
            sz,
          })
          for (let level = 1; level <= zone.levels; level += 1) {
            for (const depth of [1, 2] as const) {
              const parts: BinParts = {
                ...partsBase,
                level: pad2(level),
                depth: String(depth) as '1' | '2',
              }
              const binSy = zone.levelH * 0.62
              bins.push({
                code: formatBin(parts),
                warehouse: warehouse.code,
                zone: zone.code,
                aisle: aisleCode,
                rack: rackCode,
                level,
                depth,
                x: minX + sx / 2,
                y: zone.baseY + (level - 1) * zone.levelH + binSy / 2 + 0.08,
                z: minZ + (depth - 1) * zone.slotZ + zone.slotZ / 2,
                sx: zone.bayX * 0.86,
                sy: binSy,
                sz: zone.slotZ * 0.82,
                status: 'empty',
                skuId: null,
                qty: 0,
                capacity: spec.binCapacity,
                inboundAt: null,
              })
            }
          }
        }
      }
      return { code: zone.code, name: zone.name, aisles: aisleNames }
    })
    return {
      code: warehouse.code,
      name: warehouse.name,
      x: warehouse.x,
      z: warehouse.z,
      w: warehouse.w,
      d: warehouse.d,
      h: warehouse.h,
      zones,
    }
  })

  stockBins(spec, bins)

  const margin = 16
  const thickness = 12
  const { width, depth } = spec.park
  const roads = [
    { name: 'north', x: margin, z: margin, w: width - margin * 2, d: thickness },
    { name: 'south', x: margin, z: depth - margin - thickness, w: width - margin * 2, d: thickness },
    { name: 'west', x: margin, z: margin, w: thickness, d: depth - margin * 2 },
    { name: 'east', x: width - margin - thickness, z: margin, w: thickness, d: depth - margin * 2 },
  ]
  const gate = { x: width / 2 - 10, z: depth - margin, w: 20, d: margin, h: 6 }

  const codes = new Set<string>()
  for (const bin of bins) {
    assert(!codes.has(bin.code), `货位编号重复 ${bin.code}`)
    codes.add(bin.code)
    const warehouse = warehouses.find((item) => item.code === bin.warehouse)
    assert(warehouse, `货位 ${bin.code} 没有仓库`)
    assert(bin.x > warehouse.x && bin.x < warehouse.x + warehouse.w, `货位 ${bin.code} 超出仓库东西范围`)
    assert(bin.z > warehouse.z && bin.z < warehouse.z + warehouse.d, `货位 ${bin.code} 超出仓库南北范围`)
    assert(bin.y + bin.sy / 2 < warehouse.h, `货位 ${bin.code} 高出屋顶`)
  }
  for (const code of spec.locked) assert(codes.has(code), `锁定货位不存在 ${code}`)
  const occupied = bins.filter((bin) => bin.status === 'occupied').length
  const lockedCount = bins.filter((bin) => bin.status === 'locked').length
  assert(occupied === spec.inventory.targetCount, `有货货位 ${occupied}，种子要求 ${spec.inventory.targetCount}`)
  assert(lockedCount === spec.locked.length, '锁定货位数量不一致')

  return {
    park: spec.park,
    roads,
    gate,
    warehouses,
    racks,
    bins,
    docks: spec.docks.map((dock) => ({ ...dock })),
    vehicles: spec.vehicles.map((vehicle) => ({ ...vehicle })),
    skus: spec.skus.map((sku) => ({ ...sku })),
  }
}
