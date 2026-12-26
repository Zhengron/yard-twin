import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { OrderView, SizeGuide, Snapshot } from '@yard-twin/domain'
import { createApp } from './app.ts'

const specPath = resolve(fileURLToPath(new URL('.', import.meta.url)), '../../../seed/campus.json')

function qtyOf(snapshot: Snapshot, skuId: string): number {
  return snapshot.bins.filter((bin) => bin.skuId === skuId).reduce((sum, bin) => sum + bin.qty, 0)
}

async function boot() {
  const dir = mkdtempSync(join(tmpdir(), 'yard-twin-'))
  const opened = createApp({
    dbPath: join(dir, 'yard.sqlite'),
    specPath,
    now: () => new Date(2026, 9, 31, 9, 0, 0),
  })
  return { ...opened, dir }
}

test('健康检查和种子快照', async () => {
  const { app, store } = await boot()
  const health = await app.inject({ method: 'GET', url: '/api/health' })
  assert.equal(health.statusCode, 200)
  const response = await app.inject({ method: 'GET', url: '/api/snapshot' })
  const snapshot = response.json() as Snapshot
  assert.equal(snapshot.bins.length, 1808)
  assert.equal(snapshot.kpi.occupied, 542)
  assert.equal(snapshot.kpi.locked, 8)
  assert.equal(snapshot.kpi.empty, 1258)
  assert.equal(snapshot.kpi.docksOccupied, 1)
  const hit = await app.inject({ method: 'GET', url: '/api/search?q=P01-WH01-A-03-05-02-1' })
  assert.equal(hit.json().hits[0].kind, 'bin')
  store.close()
  await app.close()
})

test('入库确认后数量保留，取消会释放预约', async () => {
  const { app, store, dir } = await boot()
  const before = store.snapshot()
  const beforeQty = qtyOf(before, 'FG-BOX')
  const created = await app.inject({
    method: 'POST',
    url: '/api/orders/inbound',
    payload: { skuId: 'FG-BOX', qty: 10, dockCode: 'D1' },
  })
  assert.equal(created.statusCode, 200)
  const createdBody = created.json() as { order: OrderView; snapshot: Snapshot }
  assert.equal(createdBody.order.status, 'reserved')
  const target = createdBody.order.lines[0]?.binCode
  assert.ok(target)
  assert.equal(createdBody.snapshot.bins.find((bin) => bin.code === target)?.status, 'reserved')
  assert.equal(createdBody.snapshot.docks.find((dock) => dock.code === 'D1')?.status, 'occupied')

  const confirmed = await app.inject({ method: 'POST', url: `/api/orders/${createdBody.order.id}/confirm` })
  const confirmedBody = confirmed.json() as { snapshot: Snapshot }
  assert.equal(confirmedBody.snapshot.orders.find((order) => order.id === createdBody.order.id)?.status, 'done')
  assert.equal(qtyOf(confirmedBody.snapshot, 'FG-BOX'), beforeQty + 10)
  assert.equal(confirmedBody.snapshot.docks.find((dock) => dock.code === 'D1')?.status, 'free')
  assert.notEqual(confirmedBody.snapshot.bins.find((bin) => bin.code === target)?.status, 'reserved')

  const db = new DatabaseSync(join(dir, 'yard.sqlite'))
  const row = db.prepare('SELECT SUM(qty) AS qty FROM bins WHERE sku_id = ?').get('FG-BOX') as { qty: number }
  assert.equal(row.qty, beforeQty + 10)
  db.close()

  const again = await app.inject({
    method: 'POST',
    url: '/api/orders/inbound',
    payload: { skuId: 'FG-BOX', qty: 6 },
  })
  const againBody = again.json() as { order: OrderView; snapshot: Snapshot }
  const reservedCode = againBody.order.lines[0]?.binCode
  assert.equal(againBody.order.status, 'reserved')
  const qtyBeforeCancel = againBody.snapshot.bins.find((bin) => bin.code === reservedCode)?.qty
  const cancelled = await app.inject({ method: 'POST', url: `/api/orders/${againBody.order.id}/cancel` })
  const cancelledBody = cancelled.json() as { snapshot: Snapshot }
  const restored = cancelledBody.snapshot.bins.find((bin) => bin.code === reservedCode)
  assert.notEqual(restored?.status, 'reserved')
  assert.equal(restored?.qty, qtyBeforeCancel)
  assert.equal(cancelledBody.snapshot.orders.find((order) => order.id === againBody.order.id)?.status, 'cancelled')

  const busy = await app.inject({
    method: 'POST',
    url: '/api/orders/inbound',
    payload: { skuId: 'FG-BOX', qty: 4, dockCode: 'D2' },
  })
  const busyBody = busy.json() as { order: OrderView }
  assert.equal(busyBody.order.status, 'pending')
  assert.match(busyBody.order.reason ?? '', /月台/)
  assert.equal(busyBody.order.lines.length, 0)
  store.close()
  await app.close()
})

test('库存不足的出库不分配，够数的出库确认后扣减', async () => {
  const { app, store } = await boot()
  const before = store.snapshot()
  const total = qtyOf(before, 'RM-STEEL')
  const reservedBefore = before.bins.filter((bin) => bin.status === 'reserved').length
  const tooMuch = await app.inject({
    method: 'POST',
    url: '/api/orders/outbound',
    payload: { skuId: 'RM-STEEL', qty: total + 5 },
  })
  const tooMuchBody = tooMuch.json() as { order: OrderView; snapshot: Snapshot }
  assert.equal(tooMuchBody.order.status, 'pending')
  assert.match(tooMuchBody.order.reason ?? '', /库存不足/)
  assert.equal(tooMuchBody.order.lines.length, 0)
  assert.equal(tooMuchBody.snapshot.bins.filter((bin) => bin.status === 'reserved').length, reservedBefore)

  const picked = await app.inject({
    method: 'POST',
    url: '/api/orders/outbound',
    payload: { skuId: 'RM-STEEL', qty: 3 },
  })
  const pickedBody = picked.json() as { order: OrderView; snapshot: Snapshot }
  assert.equal(pickedBody.order.status, 'reserved')
  assert.ok(pickedBody.order.lines.length >= 1)
  assert.ok(pickedBody.snapshot.picks.length >= 1)
  const done = await app.inject({ method: 'POST', url: `/api/orders/${pickedBody.order.id}/confirm` })
  const doneBody = done.json() as { snapshot: Snapshot }
  assert.equal(qtyOf(doneBody.snapshot, 'RM-STEEL'), total - 3)
  assert.equal(doneBody.snapshot.kpi.outboundToday, 2)
  store.close()
  await app.close()
})

test('移库确认后两端件数同时变化', async () => {
  const { app, store } = await boot()
  const snapshot = store.snapshot()
  const source = snapshot.bins.find((bin) => bin.status === 'occupied' && bin.qty >= 5 && bin.warehouse === 'WH01')
  const target = snapshot.bins.find((bin) => bin.status === 'empty' && bin.warehouse === 'WH01' && bin.zone === 'A')
  assert.ok(source && target)
  const created = await app.inject({
    method: 'POST',
    url: '/api/orders/move',
    payload: { sourceBin: source.code, targetBin: target.code, qty: 5 },
  })
  const createdBody = created.json() as { order: OrderView }
  assert.equal(createdBody.order.status, 'reserved')
  const confirmed = await app.inject({ method: 'POST', url: `/api/orders/${createdBody.order.id}/confirm` })
  const body = confirmed.json() as { snapshot: Snapshot }
  assert.equal(body.snapshot.bins.find((bin) => bin.code === source.code)?.qty, source.qty - 5)
  assert.equal(body.snapshot.bins.find((bin) => bin.code === target.code)?.qty, 5)
  assert.equal(body.snapshot.bins.find((bin) => bin.code === target.code)?.skuId, source.skuId)

  const blocked = await app.inject({
    method: 'POST',
    url: '/api/orders/move',
    payload: { sourceBin: source.code, targetBin: target.code, qty: 9999 },
  })
  const blockedBody = blocked.json() as { order: OrderView; snapshot: Snapshot }
  assert.equal(blockedBody.order.status, 'pending')
  assert.equal(blockedBody.snapshot.bins.find((bin) => bin.code === source.code)?.qty, source.qty - 5)
  assert.equal(blockedBody.snapshot.bins.find((bin) => bin.code === target.code)?.qty, 5)
  store.close()
  await app.close()
})

test('尺寸调节写入后重启仍在，过小的值会被拒绝', async () => {
  const { app, store, dir } = await boot()
  const guideResponse = await app.inject({ method: 'GET', url: '/api/scale?level=warehouse&warehouse=WH02' })
  assert.equal(guideResponse.statusCode, 200)
  const guide = guideResponse.json() as SizeGuide
  const height = guide.fields.find((field) => field.key === 'h')
  assert.ok(height)
  const wide = height.scales.find((stop) => stop.tier === 'wide')
  assert.ok(wide)
  const applied = await app.inject({
    method: 'POST',
    url: '/api/scale',
    payload: { level: 'warehouse', warehouse: 'WH02', field: 'h', value: wide.value },
  })
  assert.equal(applied.statusCode, 200)
  const body = applied.json() as { snapshot: Snapshot }
  assert.equal(body.snapshot.warehouses.find((item) => item.code === 'WH02')?.h, wide.value)
  assert.equal(body.snapshot.bins.length, 1808)
  store.close()
  await app.close()

  const again = createApp({
    dbPath: join(dir, 'yard.sqlite'),
    specPath,
    now: () => new Date(2026, 9, 31, 9, 0, 0),
  })
  assert.equal(again.store.snapshot().warehouses.find((item) => item.code === 'WH02')?.h, wide.value)
  const rejected = await again.app.inject({
    method: 'POST',
    url: '/api/scale',
    payload: { level: 'warehouse', warehouse: 'WH02', field: 'h', value: 1 },
  })
  assert.equal(rejected.statusCode, 400)
  again.store.close()
  await again.app.close()
})
