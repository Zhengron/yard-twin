import type { ScaleAddress, ScaleLevel } from '@yard-twin/domain'
import type { Selection } from './selection.ts'

export const SCALE_TABS: { level: ScaleLevel; label: string }[] = [
  { level: 'park', label: '园区' },
  { level: 'warehouse', label: '仓库' },
  { level: 'zone', label: '库区' },
  { level: 'aisle', label: '巷道' },
  { level: 'rack', label: '货架' },
  { level: 'level', label: '层' },
  { level: 'bin', label: '货位' },
]

function parts(code: string): string[] {
  return code.split('-')
}

export function defaultScaleLevel(selection: Selection): ScaleLevel {
  if (selection.kind === 'warehouse') return 'warehouse'
  if (selection.kind === 'zone') return 'zone'
  if (selection.kind === 'aisle') return 'aisle'
  if (selection.kind === 'rack') return 'rack'
  if (selection.kind === 'bin') return 'bin'
  return 'park'
}

export function scaleTabAddress(selection: Selection, level: ScaleLevel): ScaleAddress | null {
  if (level === 'park') return { level: 'park' }
  const warehouse =
    selection.kind === 'warehouse'
      ? selection.code
      : selection.kind === 'zone' || selection.kind === 'aisle'
        ? selection.warehouse
        : selection.kind === 'rack' || selection.kind === 'bin'
          ? parts(selection.code)[1]
          : undefined
  if (!warehouse) return null
  if (level === 'warehouse') return { level, warehouse }
  const zone =
    selection.kind === 'zone' || selection.kind === 'aisle'
      ? selection.zone
      : selection.kind === 'rack' || selection.kind === 'bin'
        ? parts(selection.code)[2]
        : undefined
  if (!zone) return null
  if (level === 'zone' || level === 'level') return { level, warehouse, zone }
  const aisle =
    selection.kind === 'aisle' ? selection.aisle : selection.kind === 'rack' || selection.kind === 'bin' ? parts(selection.code)[3] : undefined
  if (level === 'aisle') return aisle ? { level, warehouse, zone, aisle } : null
  if (level === 'rack') {
    if (selection.kind === 'rack') return { level, warehouse, zone, rack: selection.code }
    if (selection.kind === 'bin') return { level, warehouse, zone, rack: parts(selection.code).slice(0, 5).join('-') }
    return null
  }
  if (level === 'bin' && selection.kind === 'bin') return { level, warehouse, zone, bin: selection.code }
  return null
}
