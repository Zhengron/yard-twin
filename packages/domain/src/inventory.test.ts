import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activePicks, allocateOutbound, applyMove, recommendPutaway, summarize } from './inventory.ts'
import type { BinRecord, OrderView, Sku } from './types.ts'

const finished: Sku = { id: 'FG-BOX', name: '纸箱成品', kind: 'finished' }
const raw: Sku = { id: 'RM-STEEL', name: '冷轧钢板', kind: 'raw' }

function bin(partial: Partial<BinRecord> & Pick<BinRecord, 'code'>): BinRecord {
  return {
    warehouse: partial.code.slice(4, 8),
    zone: partial.code.slice(9, 10),
    aisle: '01',
    rack: '01',
    level: Number(partial.code.slice(17, 19)),
    depth: 1,
    status: 'empty',
    skuId: null,
    qty: 0,
    capacity: 80,
    inboundAt: null,
    ...partial,
  }
}

test('上架跳过锁定和已占用，优先补同一物料的最小编号', () => {
  const bins = [
    bin({ code: 'P01-WH01-A-01-01-01-1', status: 'locked' }),
    bin({ code: 'P01-WH01-A-01-02-01-1', status: 'occupied', skuId: 'FG-MOTOR', qty: 10 }),
    bin({ code: 'P01-WH01-A-01-03-02-1', status: 'occupied', skuId: 'FG-BOX', qty: 70 }),
    bin({ code: 'P01-WH01-B-01-04-01-1', status: 'occupied', skuId: 'FG-BOX', qty: 20 }),
    bin({ code: 'P01-WH01-A-01-01-01-2', status: 'occupied', skuId: 'FG-BOX', qty: 30 }),
    bin({ code: 'P01-WH01-A-02-01-01-1', status: 'empty' }),
  ]
  const picked = recommendPutaway(bins, finished, 10)
  assert.deepEqual(picked, { ok: true, binCode: 'P01-WH01-A-01-01-01-2' })
})

test('没有可补货位时，在首选库区按低层和编号找空货位', () => {
  const bins = [
    bin({ code: 'P01-WH01-B-01-01-01-1', status: 'empty', level: 1 }),
    bin({ code: 'P01-WH01-A-01-02-02-1', status: 'empty', level: 2 }),
    bin({ code: 'P01-WH01-A-01-03-01-1', status: 'reserved', level: 1 }),
    bin({ code: 'P01-WH01-A-01-01-01-2', status: 'empty', level: 1 }),
    bin({ code: 'P01-WH02-R-01-01-01-1', status: 'empty', level: 1 }),
  ]
  const picked = recommendPutaway(bins, finished, 10)
  assert.deepEqual(picked, { ok: true, binCode: 'P01-WH01-A-01-01-01-2' })
  const rawPick = recommendPutaway(bins, raw, 10)
  assert.deepEqual(rawPick, { ok: true, binCode: 'P01-WH02-R-01-01-01-1' })
})

test('放不下时给出原因且不改数据', () => {
  const bins = [bin({ code: 'P01-WH01-A-01-01-01-1', status: 'occupied', skuId: 'FG-BOX', qty: 75 })]
  const before = structuredClone(bins)
  const picked = recommendPutaway(bins, finished, 10)
  assert.equal(picked.ok, false)
  if (!picked.ok) assert.match(picked.reason, /没有能放下/)
  assert.deepEqual(bins, before)
})

test('出库按入库时间分配，拣货顺序按货位编号', () => {
  const bins = [
    bin({ code: 'P01-WH01-A-01-03-01-1', status: 'occupied', skuId: 'FG-BOX', qty: 10, inboundAt: '2026-10-03T00:00:00.000Z' }),
    bin({ code: 'P01-WH01-A-01-01-01-1', status: 'occupied', skuId: 'FG-BOX', qty: 10, inboundAt: '2026-10-02T00:00:00.000Z' }),
    bin({ code: 'P01-WH01-A-01-02-01-1', status: 'occupied', skuId: 'FG-BOX', qty: 4, inboundAt: '2026-10-01T00:00:00.000Z' }),
    bin({ code: 'P01-WH01-A-01-04-01-1', status: 'locked', skuId: 'FG-BOX', qty: 50, inboundAt: '2026-09-01T00:00:00.000Z' }),
    bin({ code: 'P01-WH01-A-01-05-01-1', status: 'reserved', skuId: 'FG-BOX', qty: 50, inboundAt: '2026-09-01T00:00:00.000Z' }),
  ]
  const one = allocateOutbound(bins, 'FG-BOX', 4)
  assert.equal(one.ok, true)
  if (one.ok) assert.deepEqual(one.lines, [{ binCode: 'P01-WH01-A-01-02-01-1', qty: 4, pickSequence: 1 }])
  const many = allocateOutbound(bins, 'FG-BOX', 20)
  assert.equal(many.ok, true)
  if (many.ok) {
    assert.deepEqual(
      many.lines.map((line) => line.binCode),
      ['P01-WH01-A-01-01-01-1', 'P01-WH01-A-01-02-01-1', 'P01-WH01-A-01-03-01-1'],
    )
    assert.deepEqual(many.lines.map((line) => line.qty), [10, 4, 6])
    assert.deepEqual(many.lines.map((line) => line.pickSequence), [1, 2, 3])
  }
})

test('件数不足时整单不分配', () => {
  const bins = [bin({ code: 'P01-WH01-A-01-01-01-1', status: 'occupied', skuId: 'FG-BOX', qty: 5, inboundAt: '2026-10-01T00:00:00.000Z' })]
  const result = allocateOutbound(bins, 'FG-BOX', 8)
  assert.deepEqual(result, { ok: false, reason: '库存不足，缺 3 件', shortage: 3 })
})

test('移库成功时两端一起变，失败时原数组不变', () => {
  const bins = [
    bin({ code: 'P01-WH01-A-01-01-01-1', status: 'occupied', skuId: 'FG-BOX', qty: 12, inboundAt: '2026-10-01T00:00:00.000Z' }),
    bin({ code: 'P01-WH01-A-01-02-01-1', status: 'empty' }),
    bin({ code: 'P01-WH01-A-01-03-01-1', status: 'occupied', skuId: 'FG-MOTOR', qty: 4, inboundAt: '2026-10-02T00:00:00.000Z' }),
    bin({ code: 'P01-WH01-A-01-04-01-1', status: 'occupied', skuId: 'FG-BOX', qty: 3, inboundAt: '2026-10-04T00:00:00.000Z' }),
  ]
  const short = applyMove(bins, bins[0]!.code, bins[1]!.code, 20)
  assert.equal(short.ok, false)
  assert.equal(short.bins, bins)
  const blocked = applyMove(bins, bins[0]!.code, bins[2]!.code, 2)
  assert.equal(blocked.ok, false)
  if (!blocked.ok) assert.match(blocked.reason, /其他物料/)
  assert.equal(blocked.bins, bins)

  const moved = applyMove(bins, bins[0]!.code, bins[1]!.code, 5)
  assert.equal(moved.ok, true)
  if (moved.ok) {
    assert.equal(moved.bins[0]?.qty, 7)
    assert.equal(moved.bins[1]?.qty, 5)
    assert.equal(moved.bins[1]?.skuId, 'FG-BOX')
    assert.equal(moved.bins[1]?.status, 'occupied')
    assert.equal(moved.bins[3]?.qty, 3)
  }
  const merged = applyMove(moved.ok ? moved.bins : bins, 'P01-WH01-A-01-01-01-1', 'P01-WH01-A-01-04-01-1', 7)
  assert.equal(merged.ok, true)
  if (merged.ok) {
    assert.equal(merged.bins[0]?.status, 'empty')
    assert.equal(merged.bins[0]?.skuId, null)
    assert.equal(merged.bins[3]?.qty, 10)
    assert.equal(merged.bins[3]?.inboundAt, '2026-10-01T00:00:00.000Z')
  }
})

test('当前拣货高亮取最近一张已预约出库单', () => {
  const older: OrderView = {
    id: 'OB1',
    type: 'outbound',
    status: 'reserved',
    skuId: 'FG-BOX',
    skuName: '纸箱成品',
    qty: 1,
    dockCode: null,
    sourceBin: null,
    targetBin: null,
    reason: null,
    createdAt: '2026-10-31T01:00:00.000Z',
    lines: [{ binCode: 'A', qty: 1, pickSequence: 1, role: 'pick' }],
  }
  const newer: OrderView = { ...older, id: 'OB2', createdAt: '2026-10-31T02:00:00.000Z', lines: [{ binCode: 'B', qty: 1, pickSequence: 4, role: 'pick' }] }
  assert.deepEqual(activePicks([older, newer]), [{ binCode: 'B', sequence: 4, orderId: 'OB2' }])
  const sameTimeOlder: OrderView = { ...older, id: 'OB20261031-001', createdAt: '2026-10-31T03:00:00.000Z' }
  const sameTimeNewer: OrderView = { ...newer, id: 'OB20261031-002', createdAt: '2026-10-31T03:00:00.000Z' }
  assert.deepEqual(activePicks([sameTimeNewer, sameTimeOlder]), [{ binCode: 'B', sequence: 4, orderId: 'OB20261031-002' }])
})

test('汇总只把当天入出库算进今日', () => {
  const now = new Date(2026, 9, 31, 15, 0, 0)
  const at = (day: number, hour: number) => new Date(2026, 9, day, hour, 0, 0).toISOString()
  const kpi = summarize(
    [{ status: 'occupied' }, { status: 'empty' }, { status: 'locked' }, { status: 'reserved' }],
    [
      { type: 'inbound', createdAt: at(31, 1) },
      { type: 'outbound', createdAt: at(31, 2) },
      { type: 'move', createdAt: at(31, 3) },
      { type: 'inbound', createdAt: at(30, 23) },
    ],
    [{ status: 'occupied' }, { status: 'free' }, { status: 'reserved' }],
    now,
  )
  assert.equal(kpi.total, 4)
  assert.equal(kpi.occupied, 1)
  assert.equal(kpi.empty, 1)
  assert.equal(kpi.locked, 1)
  assert.equal(kpi.inboundToday, 1)
  assert.equal(kpi.outboundToday, 1)
  assert.equal(kpi.docksOccupied, 2)
})
