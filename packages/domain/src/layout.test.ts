import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { expandCampus, parseSpec } from './layout.ts'

const specPath = resolve(dirname(fileURLToPath(import.meta.url)), '../../../seed/campus.json')
const campus = expandCampus(parseSpec(JSON.parse(readFileSync(specPath, 'utf8'))))

test('种子园区有 1808 个货位、8 个锁定和 542 个有货货位', () => {
  assert.equal(campus.bins.length, 1808)
  assert.equal(campus.bins.filter((bin) => bin.status === 'locked').length, 8)
  assert.equal(campus.bins.filter((bin) => bin.status === 'occupied').length, 542)
  assert.equal(campus.bins.filter((bin) => bin.status === 'empty').length, 1808 - 542 - 8)
  assert.equal(campus.warehouses.length, 2)
  assert.equal(campus.docks.length, 4)
  assert.equal(campus.skus.length, 8)
  const sample = campus.bins.find((bin) => bin.code === 'P01-WH01-A-03-05-02-1')
  assert.ok(sample)
  assert.equal(sample.level, 2)
  assert.equal(sample.depth, 1)
})

test('货架铺到仓库墙边，南侧仍留出通道', () => {
  for (const warehouse of campus.warehouses) {
    const racks = campus.racks.filter((rack) => rack.warehouse === warehouse.code)
    assert.ok(racks.length >= 70)
    const minX = Math.min(...racks.map((rack) => rack.x - rack.sx / 2))
    const maxX = Math.max(...racks.map((rack) => rack.x + rack.sx / 2))
    const minZ = Math.min(...racks.map((rack) => rack.z - rack.sz / 2))
    const maxZ = Math.max(...racks.map((rack) => rack.z + rack.sz / 2))
    assert.ok(minX - warehouse.x < 2.2, `${warehouse.code} 西侧留白过大`)
    assert.ok(minZ - warehouse.z < 2.2, `${warehouse.code} 北侧留白过大`)
    assert.ok(warehouse.x + warehouse.w - maxX < 4, `${warehouse.code} 东侧留白过大`)
    const southGap = warehouse.z + warehouse.d - maxZ
    assert.ok(southGap > 3.2 && southGap < 6.5, `${warehouse.code} 南侧净空 ${southGap.toFixed(2)}`)
  }
})

test('锁定货位没有库存，成品和原料分仓存放', () => {
  for (const bin of campus.bins) {
    if (bin.status === 'locked') assert.equal(bin.qty, 0)
    if (bin.skuId?.startsWith('FG-')) assert.equal(bin.warehouse, 'WH01')
    if (bin.skuId?.startsWith('RM-')) assert.equal(bin.warehouse, 'WH02')
    if (bin.status === 'occupied') assert.ok(bin.inboundAt)
  }
})
