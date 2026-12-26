import type { BinGeom } from '@yard-twin/domain'
export type StatusFilter = 'all' | BinGeom['status'] | 'pick'
export function filterBins(bins: BinGeom[], filter: StatusFilter, picks: Set<string>): BinGeom[] {
  if (filter === 'all') return bins
  return bins.filter(bin => filter === 'pick' ? picks.has(bin.code) : bin.status === filter)
}
