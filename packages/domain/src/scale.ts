import { expandCampus } from './layout.ts'
import type { CampusSpec, WarehouseSpec, ZoneSpec } from './types.ts'

export type ScaleLevel = 'park' | 'warehouse' | 'zone' | 'aisle' | 'rack' | 'level' | 'bin'
export type ScaleTier = 'compact' | 'standard' | 'wide'

export interface ScaleAddress {
  level: ScaleLevel
  warehouse?: string
  zone?: string
  aisle?: string
  rack?: string
  bin?: string
}

export interface ScaleEdit extends ScaleAddress {
  field: string
  value: number
}

export interface ScaleStop {
  tier: ScaleTier
  label: string
  value: number
}

export interface SizeFieldGuide {
  key: string
  label: string
  unit: 'm'
  value: number
  min: number
  max: number
  recommended: number
  fallback: number
  scales: ScaleStop[]
  peerNote: string
}

export interface SizeGuide {
  level: ScaleLevel
  levelLabel: string
  target: string
  title: string
  norm: string
  fields: SizeFieldGuide[]
}

interface CatalogField {
  label: string
  recommended: number
  min: number
  max: number
}

const BIN_WIDTH = 0.86
const BIN_DEPTH = 0.82
const BIN_HEIGHT = 0.62

const CATALOG: Record<string, CatalogField> = {
  width: { label: '东西向', recommended: 240, min: 200, max: 360 },
  depth: { label: '南北向', recommended: 160, min: 120, max: 260 },
  w: { label: '宽度', recommended: 60, min: 36, max: 96 },
  d: { label: '进深', recommended: 32, min: 20, max: 64 },
  h: { label: '净高', recommended: 11, min: 7, max: 16 },
  bayX: { label: '货格宽', recommended: 2.6, min: 1.8, max: 3.6 },
  slotZ: { label: '单深', recommended: 1.05, min: 0.8, max: 1.4 },
  levelH: { label: '层高', recommended: 1.55, min: 1.1, max: 2.2 },
  pitchX: { label: '货架间距', recommended: 3.4, min: 2.6, max: 5.5 },
  pitchZ: { label: '巷距', recommended: 5.5, min: 4.8, max: 12 },
  binWidth: { label: '货位宽', recommended: 2.6 * BIN_WIDTH, min: 1.8 * BIN_WIDTH, max: 3.6 * BIN_WIDTH },
  binDepth: { label: '货位深', recommended: 1.05 * BIN_DEPTH, min: 0.8 * BIN_DEPTH, max: 1.4 * BIN_DEPTH },
  binHeight: { label: '货位高', recommended: 1.55 * BIN_HEIGHT, min: 1.1 * BIN_HEIGHT, max: 2.2 * BIN_HEIGHT },
}

const LEVEL_LABEL: Record<ScaleLevel, string> = {
  park: '园区',
  warehouse: '仓库',
  zone: '库区',
  aisle: '巷道',
  rack: '货架',
  level: '层',
  bin: '货位',
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function fail(message: string): never {
  throw new Error(message)
}

function warehouseOf(spec: CampusSpec, code: string): WarehouseSpec {
  const warehouse = spec.warehouses.find((item) => item.code === code)
  if (!warehouse) fail(`没有仓库 ${code}`)
  return warehouse
}

function zoneOf(spec: CampusSpec, warehouseCode: string, zoneCode: string): ZoneSpec {
  const zone = warehouseOf(spec, warehouseCode).zones.find((item) => item.code === zoneCode)
  if (!zone) fail(`没有库区 ${warehouseCode}-${zoneCode}`)
  return zone
}

function requireZone(address: ScaleAddress): { warehouse: string; zone: string } {
  if (!address.warehouse || !address.zone) fail('请先选到库区')
  return { warehouse: address.warehouse, zone: address.zone }
}

function zoneNeed(zone: ZoneSpec): { w: number; d: number; h: number } {
  return {
    w: zone.originX + Math.max(0, zone.racks - 1) * zone.pitchX + zone.bayX + 0.6,
    d: zone.originZ + Math.max(0, zone.aisles - 1) * zone.pitchZ + zone.slotZ * 2 + 0.6,
    h: zone.baseY + zone.levels * zone.levelH + 0.8,
  }
}

function fitWarehouse(warehouse: WarehouseSpec): { w: number; d: number; h: number } {
  const need = warehouse.zones.reduce(
    (max, zone) => {
      const next = zoneNeed(zone)
      return { w: Math.max(max.w, next.w), d: Math.max(max.d, next.d), h: Math.max(max.h, next.h) }
    },
    { w: 0, d: 0, h: 0 },
  )
  return { w: round2(need.w), d: round2(need.d), h: round2(need.h) }
}

function fitMaxWarehouse(spec: CampusSpec, warehouse: WarehouseSpec): { w: number; d: number; h: number } {
  return {
    w: round2(spec.park.width - 8 - warehouse.x),
    d: round2(spec.park.depth - 8 - warehouse.z),
    h: CATALOG.h!.max,
  }
}

function fitPark(spec: CampusSpec): { width: number; depth: number } {
  let width = 0
  let depth = 0
  for (const warehouse of spec.warehouses) {
    width = Math.max(width, warehouse.x + warehouse.w + 8)
    depth = Math.max(depth, warehouse.z + warehouse.d + 8)
  }
  for (const dock of spec.docks) {
    width = Math.max(width, dock.x + dock.w)
    depth = Math.max(depth, dock.z + dock.d)
  }
  return { width: round2(width), depth: round2(depth) }
}

function fieldGuide(
  key: string,
  value: number,
  peers: number[],
  fitMin: number,
  fitMax: number,
): SizeFieldGuide {
  const catalog = CATALOG[key]
  if (!catalog) fail(`没有尺寸项 ${key}`)
  const absMin = round2(Math.max(catalog.min, fitMin))
  const absMax = round2(Math.min(catalog.max, fitMax))
  let min = absMin
  let max = absMax
  const samples = peers.filter((item) => Number.isFinite(item) && item > 0)
  let peerNote = '当前没有其他同级可对照，范围使用基础规范。'
  if (samples.length > 0) {
    const low = Math.min(...samples)
    const high = Math.max(...samples)
    const peerMin = low * (samples.length === 1 ? 0.75 : 0.75)
    const peerMax = high * (samples.length === 1 ? 1.35 : 1.35)
    const bandMin = round2(Math.max(absMin, peerMin))
    const bandMax = round2(Math.min(absMax, peerMax))
    if (bandMin <= bandMax) {
      min = bandMin
      max = bandMax
      const lowText = round2(low)
      const highText = round2(high)
      const peerText = lowText === highText ? `同级都是 ${lowText} 米` : `同级现有 ${lowText}–${highText} 米`
      peerNote = `${peerText}，自定义限制在 ${min}–${max} 米，避免和这一档规模脱节。`
    } else {
      min = absMin
      max = Math.max(absMin, absMax)
      peerNote = `同级现有 ${round2(low)}–${round2(high)} 米。放下现有货架至少需要 ${absMin} 米，可调范围按这个下限放开到 ${max} 米。`
    }
  }
  if (min > max) {
    min = absMin
    max = absMin
    peerNote = '当前布局几乎没有调节余量。'
  }
  const mid = samples.length > 0 ? samples.reduce((sum, item) => sum + item, 0) / samples.length : catalog.recommended
  const span = max - min
  let compact = clamp(round2(mid * 0.88), min, max)
  let standard = clamp(round2(mid), min, max)
  let wide = clamp(round2(mid * 1.15), min, max)
  if (span > 0.2 && wide - compact < Math.min(0.2, span * 0.4)) {
    compact = round2(min)
    standard = round2(min + span / 2)
    wide = round2(max)
  }
  const recommended = round2(catalog.recommended)
  const fallback = round2(clamp(recommended, min, max))
  return {
    key,
    label: catalog.label,
    unit: 'm',
    value: round2(value),
    min,
    max,
    recommended,
    fallback,
    scales: [
      { tier: 'compact', label: '紧凑', value: compact },
      { tier: 'standard', label: '标准', value: standard },
      { tier: 'wide', label: '宽敞', value: wide },
    ],
    peerNote,
  }
}

function sharedNote(text: string): string {
  return text
}

export function guideFor(spec: CampusSpec, address: ScaleAddress): SizeGuide {
  if (address.level === 'park') {
    const fit = fitPark(spec)
    return {
      level: 'park',
      levelLabel: LEVEL_LABEL.park,
      target: spec.park.code,
      title: `${spec.park.code} ${spec.park.name}`,
      norm: '园区平面要包住全部仓库、环路和月台，边长用米。东西向、南北向可以分别调节，缺省取指导推荐，并限制在能放下现状的范围内。',
      fields: [
        fieldGuide('width', spec.park.width, [spec.park.width], fit.width, CATALOG.width!.max),
        fieldGuide('depth', spec.park.depth, [spec.park.depth], fit.depth, CATALOG.depth!.max),
      ],
    }
  }

  if (!address.warehouse) fail('请先选择仓库')
  const warehouse = warehouseOf(spec, address.warehouse)
  if (address.level === 'warehouse') {
    const fit = fitWarehouse(warehouse)
    const room = fitMaxWarehouse(spec, warehouse)
    const peersW = spec.warehouses.map((item) => item.w)
    const peersD = spec.warehouses.map((item) => item.d)
    const peersH = spec.warehouses.map((item) => item.h)
    return {
      level: 'warehouse',
      levelLabel: LEVEL_LABEL.warehouse,
      target: warehouse.code,
      title: `${warehouse.code} ${warehouse.name}`,
      norm: '仓库平面要包住库区货架，净高要高于最高一层货位。宽、深、高向同园其他仓库看齐，不单独做成另一档尺度。',
      fields: [
        fieldGuide('w', warehouse.w, peersW, fit.w, room.w),
        fieldGuide('d', warehouse.d, peersD, fit.d, room.d),
        fieldGuide('h', warehouse.h, peersH, fit.h, room.h),
      ],
    }
  }

  const located = requireZone(address)
  const zone = zoneOf(spec, located.warehouse, located.zone)
  const zones = spec.warehouses.flatMap((item) => item.zones)
  const titleBase = `${warehouse.code}-${zone.code} ${zone.name}`
  const aisleLabel = address.aisle ? `${titleBase} ${address.aisle} 巷` : titleBase
  const rackLabel = address.rack ?? aisleLabel
  const binLabel = address.bin ?? rackLabel

  if (address.level === 'zone') {
    return {
      level: 'zone',
      levelLabel: LEVEL_LABEL.zone,
      target: `${warehouse.code}-${zone.code}`,
      title: titleBase,
      norm: '库区尺寸决定货格、层高和巷距。调节后本库区的巷道、货架、层和货位一起变化，并与其他库区保持同一量级。',
      fields: [
        fieldGuide('bayX', zone.bayX, zones.map((item) => item.bayX), CATALOG.bayX!.min, Math.min(CATALOG.bayX!.max, zone.pitchX - 0.25)),
        fieldGuide('slotZ', zone.slotZ, zones.map((item) => item.slotZ), CATALOG.slotZ!.min, Math.min(CATALOG.slotZ!.max, (zone.pitchZ - 2.2) / 2)),
        fieldGuide('levelH', zone.levelH, zones.map((item) => item.levelH), CATALOG.levelH!.min, levelCap(warehouse, zone)),
        fieldGuide('pitchX', zone.pitchX, zones.map((item) => item.pitchX), zone.bayX + 0.25, pitchCapX(warehouse, zone)),
        fieldGuide('pitchZ', zone.pitchZ, zones.map((item) => item.pitchZ), zone.slotZ * 2 + 2.2, pitchCapZ(warehouse, zone)),
      ],
    }
  }

  if (address.level === 'aisle') {
    return {
      level: 'aisle',
      levelLabel: LEVEL_LABEL.aisle,
      target: `${warehouse.code}-${zone.code}-${address.aisle ?? ''}`,
      title: aisleLabel,
      norm: sharedNote('巷距是相邻巷道的中心距，要留出通道。本库区各巷共用这一间距，改一处就与同级巷道对齐。'),
      fields: [
        fieldGuide('pitchZ', zone.pitchZ, zones.map((item) => item.pitchZ), zone.slotZ * 2 + 2.2, pitchCapZ(warehouse, zone)),
      ],
    }
  }

  if (address.level === 'rack') {
    return {
      level: 'rack',
      levelLabel: LEVEL_LABEL.rack,
      target: address.rack ?? `${warehouse.code}-${zone.code}`,
      title: rackLabel,
      norm: '货格宽是沿巷方向的一档宽度，单深是垂直于巷道的一格深度。本库区货架共用这两个尺寸。',
      fields: [
        fieldGuide('bayX', zone.bayX, zones.map((item) => item.bayX), CATALOG.bayX!.min, Math.min(CATALOG.bayX!.max, zone.pitchX - 0.25)),
        fieldGuide('slotZ', zone.slotZ, zones.map((item) => item.slotZ), CATALOG.slotZ!.min, Math.min(CATALOG.slotZ!.max, (zone.pitchZ - 2.2) / 2)),
      ],
    }
  }

  if (address.level === 'level') {
    return {
      level: 'level',
      levelLabel: LEVEL_LABEL.level,
      target: `${warehouse.code}-${zone.code}`,
      title: `${titleBase} 层高`,
      norm: '层高是每一层货位占用的垂直节距，含货格和梁的空隙。本库区各层共用这个层高，净高不能顶到屋面。',
      fields: [fieldGuide('levelH', zone.levelH, zones.map((item) => item.levelH), CATALOG.levelH!.min, levelCap(warehouse, zone))],
    }
  }

  return {
    level: 'bin',
    levelLabel: LEVEL_LABEL.bin,
    target: address.bin ?? `${warehouse.code}-${zone.code}`,
    title: binLabel,
    norm: '货位净尺寸由货格宽、单深和层高换算。本库区货位共用这一套净尺寸，自定义时仍向其他库区的货位看齐。',
    fields: [
      fieldGuide('binWidth', zone.bayX * BIN_WIDTH, zones.map((item) => item.bayX * BIN_WIDTH), CATALOG.binWidth!.min, Math.min(CATALOG.binWidth!.max, (zone.pitchX - 0.25) * BIN_WIDTH)),
      fieldGuide('binDepth', zone.slotZ * BIN_DEPTH, zones.map((item) => item.slotZ * BIN_DEPTH), CATALOG.binDepth!.min, Math.min(CATALOG.binDepth!.max, ((zone.pitchZ - 2.2) / 2) * BIN_DEPTH)),
      fieldGuide('binHeight', zone.levelH * BIN_HEIGHT, zones.map((item) => item.levelH * BIN_HEIGHT), CATALOG.binHeight!.min, levelCap(warehouse, zone) * BIN_HEIGHT),
    ],
  }
}

function levelCap(warehouse: WarehouseSpec, zone: ZoneSpec): number {
  const cap = (warehouse.h - 0.8 - zone.baseY) / zone.levels
  return round2(Math.min(CATALOG.levelH!.max, cap))
}

function pitchCapX(warehouse: WarehouseSpec, zone: ZoneSpec): number {
  if (zone.racks <= 1) return CATALOG.pitchX!.max
  const cap = (warehouse.w - 0.6 - zone.originX - zone.bayX) / (zone.racks - 1)
  return round2(Math.min(CATALOG.pitchX!.max, cap))
}

function pitchCapZ(warehouse: WarehouseSpec, zone: ZoneSpec): number {
  if (zone.aisles <= 1) return CATALOG.pitchZ!.max
  const cap = (warehouse.d - 0.6 - zone.originZ - zone.slotZ * 2) / (zone.aisles - 1)
  return round2(Math.min(CATALOG.pitchZ!.max, cap))
}

function assertFits(spec: CampusSpec): void {
  const margin = 8
  for (const warehouse of spec.warehouses) {
    if (warehouse.x < margin || warehouse.z < margin) fail('仓库要留在园区道路内侧')
    if (warehouse.x + warehouse.w > spec.park.width - margin || warehouse.z + warehouse.d > spec.park.depth - margin) {
      fail('园区边长要包住仓库和环路')
    }
    for (const zone of warehouse.zones) {
      if (zone.pitchX < zone.bayX + 0.25) fail('货架间距必须大于货格宽度')
      if (zone.pitchZ < zone.slotZ * 2 + 2.2) fail('巷距必须留出通道')
      const need = zoneNeed(zone)
      if (warehouse.w + 0.01 < need.w || warehouse.d + 0.01 < need.d || warehouse.h + 0.01 < need.h) {
        fail(`${warehouse.code} 小于 ${zone.code} 区所需的 ${need.w.toFixed(1)}×${need.d.toFixed(1)}×${need.h.toFixed(1)} 米`)
      }
    }
  }
  for (const dock of spec.docks) {
    if (dock.x < 0 || dock.z < 0 || dock.x + dock.w > spec.park.width || dock.z + dock.d > spec.park.depth) {
      fail('园区边长要包住月台')
    }
  }
}

function writeZone(zone: ZoneSpec, key: string, value: number): void {
  if (key === 'binWidth') zone.bayX = round2(value / BIN_WIDTH)
  else if (key === 'binDepth') zone.slotZ = round2(value / BIN_DEPTH)
  else if (key === 'binHeight') zone.levelH = round2(value / BIN_HEIGHT)
  else if (key === 'bayX' || key === 'slotZ' || key === 'levelH' || key === 'pitchX' || key === 'pitchZ') {
    zone[key] = value
  }
  else fail(`库区没有尺寸项 ${key}`)
}

export function applyScale(spec: CampusSpec, edit: ScaleEdit): CampusSpec {
  const guide = guideFor(spec, edit)
  const field = guide.fields.find((item) => item.key === edit.field)
  if (!field) fail('没有这个尺寸项')
  if (!Number.isFinite(edit.value)) fail('尺寸必须是数字')
  const value = round2(edit.value)
  if (value < field.min - 0.001 || value > field.max + 0.001) {
    fail(`${field.label}要在 ${field.min} 到 ${field.max} 米之间，才和同级规模匹配`)
  }
  const next = structuredClone(spec)
  if (edit.level === 'park') {
    if (edit.field !== 'width' && edit.field !== 'depth') fail('园区只能调东西向和南北向')
    next.park[edit.field] = value
  } else if (edit.level === 'warehouse') {
    if (!edit.warehouse) fail('请先选择仓库')
    const warehouse = warehouseOf(next, edit.warehouse)
    if (edit.field !== 'w' && edit.field !== 'd' && edit.field !== 'h') fail('仓库只能调宽度、进深和净高')
    warehouse[edit.field] = value
  } else {
    const located = requireZone(edit)
    writeZone(zoneOf(next, located.warehouse, located.zone), edit.field, value)
  }
  assertFits(next)
  try {
    expandCampus(next)
  } catch (error) {
    const message = error instanceof Error ? error.message : '放不下'
    fail(`这个尺寸放不下现有货架：${message}`)
  }
  return next
}
