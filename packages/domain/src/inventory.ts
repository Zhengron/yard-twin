import type { BinRecord, OrderView, PickMark, Sku } from './types.ts'

export interface SkuPlace {
  warehouse: string
  zone: string
}

export function preferredLocation(sku: Pick<Sku, 'kind'>): SkuPlace {
  if (sku.kind === 'finished') return { warehouse: 'WH01', zone: 'A' }
  return { warehouse: 'WH02', zone: 'R' }
}

export type Plan =
  | { ok: true }
  | { ok: false; reason: string }

function positiveQty(qty: number): Plan {
  if (!Number.isInteger(qty) || qty <= 0) return { ok: false, reason: '件数必须是正整数' }
  return { ok: true }
}

export function recommendPutaway(
  bins: BinRecord[],
  sku: Sku,
  qty: number,
): { ok: true; binCode: string } | { ok: false; reason: string } {
  const qtyCheck = positiveQty(qty)
  if (!qtyCheck.ok) return qtyCheck
  const place = preferredLocation(sku)
  const usable = bins.filter((bin) => bin.status !== 'locked' && bin.status !== 'reserved')

  const topUps = usable
    .filter(
      (bin) =>
        bin.warehouse === place.warehouse &&
        bin.status === 'occupied' &&
        bin.skuId === sku.id &&
        bin.qty + qty <= bin.capacity,
    )
    .sort((a, b) => a.code.localeCompare(b.code))
  if (topUps[0]) return { ok: true, binCode: topUps[0].code }

  const empties = usable
    .filter(
      (bin) =>
        bin.warehouse === place.warehouse &&
        bin.zone === place.zone &&
        bin.status === 'empty' &&
        qty <= bin.capacity,
    )
    .sort((a, b) => a.level - b.level || a.code.localeCompare(b.code))
  if (empties[0]) return { ok: true, binCode: empties[0].code }
  return { ok: false, reason: '没有能放下该件数的货位' }
}

export interface AllocationLine {
  binCode: string
  qty: number
  pickSequence: number
}

export function allocateOutbound(
  bins: BinRecord[],
  skuId: string,
  qty: number,
): { ok: true; lines: AllocationLine[] } | { ok: false; reason: string; shortage: number } {
  const qtyCheck = positiveQty(qty)
  if (!qtyCheck.ok) return { ...qtyCheck, shortage: qty }
  const pool = bins
    .filter((bin) => bin.status === 'occupied' && bin.skuId === skuId && bin.qty > 0 && bin.inboundAt)
    .sort((a, b) => a.inboundAt!.localeCompare(b.inboundAt!) || a.code.localeCompare(b.code))
  const available = pool.reduce((sum, bin) => sum + bin.qty, 0)
  if (available < qty) {
    return { ok: false, reason: `库存不足，缺 ${qty - available} 件`, shortage: qty - available }
  }
  const taken: { binCode: string; qty: number }[] = []
  let remain = qty
  for (const bin of pool) {
    if (remain === 0) break
    const use = Math.min(bin.qty, remain)
    taken.push({ binCode: bin.code, qty: use })
    remain -= use
  }
  const lines = [...taken]
    .sort((a, b) => a.binCode.localeCompare(b.binCode))
    .map((line, index) => ({ ...line, pickSequence: index + 1 }))
  return { ok: true, lines }
}

export function applyMove(
  bins: BinRecord[],
  sourceCode: string,
  targetCode: string,
  qty: number,
): { ok: true; bins: BinRecord[] } | { ok: false; reason: string; bins: BinRecord[] } {
  const fail = (reason: string) => ({ ok: false as const, reason, bins })
  const qtyCheck = positiveQty(qty)
  if (!qtyCheck.ok) return fail(qtyCheck.reason)
  if (sourceCode === targetCode) return fail('源货位与目标货位相同')
  const source = bins.find((bin) => bin.code === sourceCode)
  const target = bins.find((bin) => bin.code === targetCode)
  if (!source) return fail('源货位不存在')
  if (!target) return fail('目标货位不存在')
  if (source.status === 'locked' || target.status === 'locked') return fail('货位已锁定')
  if (source.status === 'reserved' || target.status === 'reserved') return fail('货位已被预约')
  if (source.status !== 'occupied' || !source.skuId || source.qty < qty) return fail('源货位件数不足')
  const sameSku = target.status === 'occupied' && target.skuId === source.skuId
  const emptyTarget = target.status === 'empty' && target.qty === 0
  if (!sameSku && !emptyTarget) return fail('目标货位已有其他物料')
  if (target.qty + qty > target.capacity) return fail('目标货位容量不足')

  const next = bins.map((bin) => ({ ...bin }))
  const nextSource = next.find((bin) => bin.code === sourceCode)!
  const nextTarget = next.find((bin) => bin.code === targetCode)!
  nextSource.qty -= qty
  if (nextSource.qty === 0) {
    nextSource.status = 'empty'
    nextSource.skuId = null
    nextSource.inboundAt = null
  }
  if (emptyTarget) {
    nextTarget.skuId = source.skuId
    nextTarget.inboundAt = source.inboundAt
  } else if (source.inboundAt && nextTarget.inboundAt && source.inboundAt < nextTarget.inboundAt) {
    nextTarget.inboundAt = source.inboundAt
  }
  nextTarget.qty += qty
  nextTarget.status = 'occupied'
  return { ok: true, bins: next }
}

export function activePicks(orders: OrderView[]): PickMark[] {
  const open = orders
    .filter((order) => order.type === 'outbound' && order.status === 'reserved')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
  const latest = open[open.length - 1]
  if (!latest) return []
  return latest.lines
    .filter((line) => line.role === 'pick')
    .map((line) => ({ binCode: line.binCode, sequence: line.pickSequence, orderId: latest.id }))
}

export function summarize(
  bins: { status: string }[],
  orders: { type: string; createdAt: string }[],
  docks: { status: string }[],
  now: Date,
): {
  total: number
  occupied: number
  empty: number
  locked: number
  inboundToday: number
  outboundToday: number
  docksOccupied: number
} {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  const startIso = start.toISOString()
  const endIso = end.toISOString()
  const today = (order: { type: string; createdAt: string }, type: string) =>
    order.type === type && order.createdAt >= startIso && order.createdAt < endIso
  return {
    total: bins.length,
    occupied: bins.filter((bin) => bin.status === 'occupied').length,
    empty: bins.filter((bin) => bin.status === 'empty').length,
    locked: bins.filter((bin) => bin.status === 'locked').length,
    inboundToday: orders.filter((order) => today(order, 'inbound')).length,
    outboundToday: orders.filter((order) => today(order, 'outbound')).length,
    docksOccupied: docks.filter((dock) => dock.status === 'occupied' || dock.status === 'reserved').length,
  }
}

export function restoredStatus(qty: number, locked: boolean): 'empty' | 'occupied' | 'locked' {
  if (locked) return 'locked'
  return qty > 0 ? 'occupied' : 'empty'
}
