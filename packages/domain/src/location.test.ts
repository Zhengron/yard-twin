import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classifyCode, formatBin, searchCampus } from './location.ts'
import type { Sku } from './types.ts'

const skus: Sku[] = [
  { id: 'FG-MOTOR', name: '电机总成', kind: 'finished' },
  { id: 'RM-STEEL', name: '冷轧钢板', kind: 'raw' },
]

const bins = [
  { code: 'P01-WH01-A-03-05-02-1', warehouse: 'WH01', skuId: 'FG-MOTOR', qty: 20, status: 'occupied' },
  { code: 'P01-WH01-A-03-05-01-1', warehouse: 'WH01', skuId: null, qty: 0, status: 'empty' },
  { code: 'P01-WH02-R-01-01-01-1', warehouse: 'WH02', skuId: 'RM-STEEL', qty: 8, status: 'occupied' },
]

test('货位编号可以解析并回写', () => {
  const code = 'P01-WH01-A-03-05-02-1'
  const parsed = classifyCode(`  ${code.toLowerCase()} `)
  assert.equal(parsed.kind, 'bin')
  if (parsed.kind !== 'bin') return
  assert.equal(formatBin(parsed.parts), code)
  assert.equal(parsed.warehouse, 'WH01')
})

test('前缀区分仓库与货架', () => {
  const rack = classifyCode('P01-WH01-A-03-05')
  assert.equal(rack.kind, 'rack')
  if (rack.kind === 'rack') assert.equal(rack.code, 'P01-WH01-A-03-05')
  const warehouse = classifyCode('P01-WH02')
  assert.equal(warehouse.kind, 'warehouse')
  if (warehouse.kind === 'warehouse') assert.equal(warehouse.warehouse, 'WH02')
})

test('非法深度和缺段会被拒绝', () => {
  const depth = classifyCode('P01-WH01-A-03-05-02-3')
  assert.equal(depth.kind, 'invalid')
  if (depth.kind === 'invalid') assert.match(depth.reason, /深度/)
  const short = classifyCode('P01-WH01-A')
  assert.equal(short.kind, 'invalid')
  const dirty = classifyCode('P01-WH01-A-3-5-2-1')
  assert.equal(dirty.kind, 'invalid')
})

test('搜索命中货位、货架、仓库和物料', () => {
  assert.equal(searchCampus('P01-WH01-A-03-05-02-1', bins, skus).hits[0]?.kind, 'bin')
  assert.equal(searchCampus('P01-WH01-A-03-05', bins, skus).hits[0]?.kind, 'rack')
  assert.equal(searchCampus('P01-WH01', bins, skus).hits[0]?.kind, 'warehouse')
  const byName = searchCampus('电机', bins, skus)
  assert.equal(byName.hits.length, 1)
  assert.equal(byName.hits[0]?.code, 'P01-WH01-A-03-05-02-1')
  const missing = searchCampus('P01-WH01-A-03-05-02-3', bins, skus)
  assert.equal(missing.hits.length, 0)
  assert.match(missing.error ?? '', /深度/)
})
