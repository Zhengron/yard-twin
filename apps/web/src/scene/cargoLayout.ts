import type { BinGeom, RackGeom } from '@yard-twin/domain'

export interface CargoBox { code: string; x: number; y: number; z: number; sx: number; sy: number; sz: number }
// Visual packaging presets in metres, not authoritative SKU packaging master data.
export const BOX_SIZES: Record<string, readonly [number, number, number]> = {
  'FG-LABEL': [0.3, 0.2, 0.2], 'FG-CABLE': [0.4, 0.25, 0.3],
  'FG-BOX': [0.6, 0.4, 0.4], 'FG-MOTOR': [0.8, 0.6, 0.6],
  'FG-PANEL': [0.8, 0.2, 0.6], 'RM-STEEL': [1.2, 0.18, 0.6],
  'RM-RESIN': [0.6, 0.4, 0.4], 'RM-CARTON': [0.8, 0.3, 0.6],
}
export function packCargo(bins: BinGeom[], hidden: readonly string[] = []): CargoBox[] {
  const excluded = new Set(hidden)
  const result: CargoBox[] = []
  for (const bin of bins) {
    if (!(bin.qty > 0) || excluded.has(bin.code)) continue
    const [sx, sy, sz] = BOX_SIZES[bin.skuId ?? ''] ?? BOX_SIZES['FG-BOX']!
    const nx = Math.max(0, Math.floor((bin.sx - 0.08 + 0.02) / (sx + 0.02)))
    const nz = Math.max(0, Math.floor((bin.sz - 0.08 + 0.02) / (sz + 0.02)))
    const ny = Math.max(0, Math.floor((bin.sy - 0.12) / sy))
    const count = Math.min(Math.floor(bin.qty), nx * nz * ny)
    for (let i = 0; i < count; i++) {
      const col = i % nx, row = Math.floor(i / nx) % nz, layer = Math.floor(i / (nx * nz))
      result.push({ code: bin.code, sx, sy, sz,
        x: bin.x - (nx - 1) * (sx + 0.02) / 2 + col * (sx + 0.02),
        y: bin.y - bin.sy / 2 + 0.08 + layer * sy,
        z: bin.z - (nz - 1) * (sz + 0.02) / 2 + row * (sz + 0.02) })
    }
  }
  return result
}
export function continuousDecks(racks: RackGeom[], bins: BinGeom[]): CargoBox[] {
  const rackIndex = new Map(racks.map(rack => [rack.code, rack]))
  const rows = new Map<string, CargoBox>()
  for (const bin of bins) {
    const rack = rackIndex.get(bin.code.split('-').slice(0, 5).join('-'))
    if (!rack) continue
    const key = `${bin.warehouse}|${bin.zone}|${bin.aisle}|${bin.level}`
    const left = rack.x - rack.sx / 2, right = rack.x + rack.sx / 2
    const existing = rows.get(key)
    if (existing) {
      const min = Math.min(existing.x - existing.sx / 2, left)
      const max = Math.max(existing.x + existing.sx / 2, right)
      existing.x = (min + max) / 2; existing.sx = max - min
    } else rows.set(key, {code: key, x: rack.x, y: bin.y - bin.sy / 2 + 0.04,
      z: rack.z, sx: rack.sx, sy: 0.08, sz: rack.sz})
  }
  return [...rows.values()]
}
