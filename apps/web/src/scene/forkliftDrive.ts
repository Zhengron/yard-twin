import type { ForkPlan, OrderView, Snapshot } from '@yard-twin/domain'
import { planForkliftJob } from '@yard-twin/domain'

function deckY(bin: { y: number; sy: number }) {
  const deck = Math.min(0.08, bin.sy * 0.22)
  return bin.y - bin.sy / 2 + deck
}

export function buildForkJob(snapshot: Snapshot, order: OrderView): ForkPlan {
  const wanted = new Set(order.lines.map((line) => line.binCode))
  const bins = snapshot.bins.filter((bin) => wanted.has(bin.code))
  if (bins.length === 0) return { ok: false, reason: '这张单据没有可执行的货位' }
  const warehouseCode = bins[0]!.warehouse
  if (bins.some((bin) => bin.warehouse !== warehouseCode)) {
    return { ok: false, reason: '这张单据跨了仓库，叉车一次只进一座仓' }
  }
  const warehouse = snapshot.warehouses.find((item) => item.code === warehouseCode)
  if (!warehouse) return { ok: false, reason: '仓库不存在' }
  return planForkliftJob({
    type: order.type,
    warehouse,
    trucks: snapshot.vehicles.map((vehicle) => {
      const dock = snapshot.docks.find((item) => item.code === vehicle.dock)
      return {
        code: vehicle.code,
        x: vehicle.x,
        z: vehicle.z,
        status: vehicle.status,
        warehouse: vehicle.status === 'docked' && dock ? dock.warehouse : null,
      }
    }),
    bins: bins.map((bin) => {
      const rack = snapshot.racks.find(
        (item) => item.warehouse === bin.warehouse && item.zone === bin.zone && item.aisle === bin.aisle && item.rack === bin.rack,
      )
      return {
        code: bin.code,
        warehouse: bin.warehouse,
        x: bin.x,
        z: bin.z,
        faceZ: rack ? rack.z + rack.sz / 2 + 1.15 : bin.z + bin.sz / 2 + 1.15,
        deckY: deckY(bin),
      }
    }),
    lines: order.lines.map((line) => ({
      binCode: line.binCode,
      role: line.role,
      pickSequence: line.pickSequence,
    })),
  })
}
