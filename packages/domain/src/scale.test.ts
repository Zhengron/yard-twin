import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { expandCampus, parseSpec } from './layout.ts'
import { applyScale, guideFor } from './scale.ts'

const specPath = resolve(dirname(fileURLToPath(import.meta.url)), '../../../seed/campus.json')
const spec = parseSpec(JSON.parse(readFileSync(specPath, 'utf8')))

test('园区尺寸给出推荐、三档规模，并限制在能放下现状的范围内', () => {
  const guide = guideFor(spec, { level: 'park' })
  const width = guide.fields.find((field) => field.key === 'width')
  assert.ok(width)
  assert.equal(width.recommended, 240)
  assert.equal(width.value, 240)
  assert.ok(width.min <= width.value && width.value <= width.max)
  assert.deepEqual(
    width.scales.map((stop) => stop.label),
    ['紧凑', '标准', '宽敞'],
  )
  for (const stop of width.scales) {
    assert.ok(stop.value >= width.min && stop.value <= width.max)
  }
  assert.ok(width.scales[2]!.value >= width.scales[1]!.value)
  assert.ok(width.scales[1]!.value >= width.scales[0]!.value)
  assert.equal(width.fallback, 240)
})

test('仓库宽度向另一座仓库看齐，过小的自定义会被拒绝', () => {
  const guide = guideFor(spec, { level: 'warehouse', warehouse: 'WH01' })
  const width = guide.fields.find((field) => field.key === 'w')
  assert.ok(width)
  assert.ok(width.min > 50)
  assert.ok(width.max < 100)
  assert.match(width.peerNote, /同级现有/)
  assert.throws(() => applyScale(spec, { level: 'warehouse', warehouse: 'WH01', field: 'w', value: 20 }), /同级规模/)
})

test('套用标准档后货位数量和编号不变', () => {
  const guide = guideFor(spec, { level: 'zone', warehouse: 'WH01', zone: 'A' })
  const bay = guide.fields.find((field) => field.key === 'bayX')
  assert.ok(bay)
  const standard = bay.scales.find((stop) => stop.tier === 'standard')
  assert.ok(standard)
  const next = applyScale(spec, { level: 'zone', warehouse: 'WH01', zone: 'A', field: 'bayX', value: standard.value })
  const expanded = expandCampus(next)
  assert.equal(expanded.bins.length, 1808)
  assert.ok(expanded.bins.some((bin) => bin.code === 'P01-WH01-A-03-05-02-1'))
  const sample = expanded.racks.find((rack) => rack.code === 'P01-WH01-A-03-05')
  assert.ok(sample)
  assert.ok(Math.abs(sample.sx - standard.value) < 0.02)
})

test('货位净宽按同级货格换算，超出会在展开前被拦住', () => {
  const guide = guideFor(spec, { level: 'bin', warehouse: 'WH01', zone: 'A', bin: 'P01-WH01-A-03-05-02-1' })
  const width = guide.fields.find((field) => field.key === 'binWidth')
  assert.ok(width)
  assert.ok(Math.abs(width.value - 2.45 * 0.86) < 0.02)
  assert.throws(() => applyScale(spec, { level: 'bin', warehouse: 'WH01', zone: 'A', field: 'binWidth', value: 9 }), /同级规模|放不下/)
})
