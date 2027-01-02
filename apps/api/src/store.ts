import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  activePicks,
  allocateOutbound,
  applyMove,
  applyScale,
  expandCampus,
  guideFor,
  parseSpec,
  recommendPutaway,
  restoredStatus,
  searchCampus,
  summarize,
  type BinGeom,
  type BinRecord,
  type CampusSpec,
  type ExpandedCampus,
  type ScaleAddress,
  type ScaleEdit,
  type OrderLineView,
  type OrderStatus,
  type OrderType,
  type OrderView,
  type Snapshot,
  type VehicleStatus,
} from '@yard-twin/domain'

function sql<T>(value: unknown): T {
  return value as T
}

export class HttpError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

interface BinRow {
  code: string
  status: BinGeom['status']
  sku_id: string | null
  qty: number
  capacity: number
  inbound_at: string | null
}

interface DockRow {
  code: string
  status: 'free' | 'occupied' | 'reserved'
  hold: string | null
}

interface VehicleRow {
  code: string
  status: VehicleStatus
}

interface OrderRow {
  id: string
  type: OrderType
  status: OrderStatus
  sku_id: string | null
  qty: number
  dock_code: string | null
  source_bin: string | null
  target_bin: string | null
  reason: string | null
  created_at: string
  updated_at: string
}

interface LineRow {
  order_id: string
  bin_code: string
  qty: number
  pick_sequence: number
  role: OrderLineView['role']
}

export class Store {
  private readonly db: DatabaseSync
  private geom: Map<string, BinGeom>
  private spec: CampusSpec
  private expanded: ExpandedCampus

  constructor(
    dbPath: string,
    spec: CampusSpec,
    expanded: ExpandedCampus,
    private readonly now: () => Date,
  ) {
    mkdirSync(dirname(dbPath), { recursive: true })
    this.db = new DatabaseSync(dbPath)
    this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec('PRAGMA foreign_keys = ON')
    this.spec = spec
    this.expanded = expanded
    this.geom = new Map(expanded.bins.map((bin) => [bin.code, bin]))
    this.migrate()
    this.loadLayout()
    this.ensureSeeded()
  }

  close(): void {
    this.db.close()
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS skus (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS bins (
        code TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        sku_id TEXT,
        qty INTEGER NOT NULL,
        capacity INTEGER NOT NULL,
        inbound_at TEXT
      );
      CREATE TABLE IF NOT EXISTS docks (
        code TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        hold TEXT
      );
      CREATE TABLE IF NOT EXISTS vehicles (
        code TEXT PRIMARY KEY,
        status TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        status TEXT NOT NULL,
        sku_id TEXT,
        qty INTEGER NOT NULL,
        dock_code TEXT,
        source_bin TEXT,
        target_bin TEXT,
        reason TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS layout_spec (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        spec TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS order_lines (
        order_id TEXT NOT NULL,
        bin_code TEXT NOT NULL,
        qty INTEGER NOT NULL,
        pick_sequence INTEGER NOT NULL,
        role TEXT NOT NULL,
        PRIMARY KEY (order_id, bin_code, role)
      );
    `)
  }

  private loadLayout(): void {
    const row = this.db.prepare('SELECT spec FROM layout_spec WHERE id = 1').get() as { spec: string } | undefined
    if (!row) return
    let parsed: CampusSpec
    try {
      parsed = parseSpec(JSON.parse(row.spec))
    } catch {
      throw new Error('已保存的尺寸无法读取，请删除 data 目录下的数据库后重启')
    }
    const expanded = expandCampus(parsed)
    this.spec = parsed
    this.expanded = expanded
    this.geom = new Map(expanded.bins.map((bin) => [bin.code, bin]))
  }

  private ensureSeeded(): void {
    const row = sql<{ count: number }>(this.db.prepare('SELECT COUNT(*) AS count FROM bins').get())
    if (row.count === 0) {
      this.seed()
      return
    }
    if (row.count !== this.expanded.bins.length) {
      throw new Error('数据库货位数与种子不一致，请删除 data 目录下的 yard.sqlite 后重启')
    }
  }

  private seed(): void {
    const insertSku = this.db.prepare('INSERT INTO skus (id, name, kind) VALUES (?, ?, ?)')
    const insertBin = this.db.prepare(
      'INSERT INTO bins (code, status, sku_id, qty, capacity, inbound_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    const insertDock = this.db.prepare('INSERT INTO docks (code, status, hold) VALUES (?, ?, ?)')
    const insertVehicle = this.db.prepare('INSERT INTO vehicles (code, status) VALUES (?, ?)')
    this.transaction(() => {
      for (const sku of this.spec.skus) insertSku.run(sku.id, sku.name, sku.kind)
      for (const bin of this.expanded.bins) {
        insertBin.run(bin.code, bin.status, bin.skuId, bin.qty, bin.capacity, bin.inboundAt)
      }
      for (const dock of this.spec.docks) insertDock.run(dock.code, dock.status, dock.hold)
      for (const vehicle of this.spec.vehicles) insertVehicle.run(vehicle.code, vehicle.status)
    })
  }

  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  private binRows(): BinRow[] {
    return sql<BinRow[]>(this.db.prepare('SELECT code, status, sku_id, qty, capacity, inbound_at FROM bins').all())
  }

  private liveBins(): BinGeom[] {
    return this.binRows().map((row) => {
      const geom = this.geom.get(row.code)
      if (!geom) throw new Error(`未知货位 ${row.code}`)
      return {
        ...geom,
        status: row.status,
        skuId: row.sku_id,
        qty: row.qty,
        capacity: row.capacity,
        inboundAt: row.inbound_at,
      }
    })
  }

  private records(): BinRecord[] {
    return this.liveBins()
  }

  private skuName(id: string | null): string | null {
    if (!id) return null
    return this.spec.skus.find((sku) => sku.id === id)?.name ?? null
  }

  private linesFor(orderIds: string[]): Map<string, OrderLineView[]> {
    const map = new Map<string, OrderLineView[]>()
    if (orderIds.length === 0) return map
    const rows = sql<LineRow[]>(this.db.prepare('SELECT order_id, bin_code, qty, pick_sequence, role FROM order_lines').all())
    for (const row of rows) {
      if (!orderIds.includes(row.order_id)) continue
      const list = map.get(row.order_id) ?? []
      list.push({ binCode: row.bin_code, qty: row.qty, pickSequence: row.pick_sequence, role: row.role })
      map.set(row.order_id, list)
    }
    for (const list of map.values()) list.sort((a, b) => a.pickSequence - b.pickSequence)
    return map
  }

  private orderViews(): OrderView[] {
    const rows = sql<OrderRow[]>(
      this.db
        .prepare(
          'SELECT id, type, status, sku_id, qty, dock_code, source_bin, target_bin, reason, created_at, updated_at FROM orders ORDER BY created_at DESC, id DESC',
        )
        .all(),
    )
    const lines = this.linesFor(rows.map((row) => row.id))
    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      status: row.status,
      skuId: row.sku_id,
      skuName: this.skuName(row.sku_id),
      qty: row.qty,
      dockCode: row.dock_code,
      sourceBin: row.source_bin,
      targetBin: row.target_bin,
      reason: row.reason,
      createdAt: row.created_at,
      lines: lines.get(row.id) ?? [],
    }))
  }

  snapshot(): Snapshot {
    const bins = this.liveBins()
    const docks = sql<DockRow[]>(this.db.prepare('SELECT code, status, hold FROM docks').all())
    const vehicles = sql<VehicleRow[]>(this.db.prepare('SELECT code, status FROM vehicles').all())
    const orders = this.orderViews()
    const now = this.now()
    return {
      generatedAt: now.toISOString(),
      park: this.expanded.park,
      roads: this.expanded.roads,
      gate: this.expanded.gate,
      warehouses: this.expanded.warehouses,
      racks: this.expanded.racks,
      bins,
      docks: this.expanded.docks.map((dock) => {
        const live = docks.find((item) => item.code === dock.code)
        return { ...dock, status: live?.status ?? dock.status, hold: live?.hold ?? dock.hold }
      }),
      vehicles: this.expanded.vehicles.map((vehicle) => {
        const live = vehicles.find((item) => item.code === vehicle.code)
        return { ...vehicle, status: live?.status ?? vehicle.status }
      }),
      skus: this.expanded.skus,
      orders,
      picks: activePicks(orders),
      kpi: summarize(bins, orders, docks, now),
    }
  }

  scaleGuide(address: ScaleAddress) {
    try {
      return guideFor(this.spec, address)
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : '无法计算尺寸')
    }
  }

  applyLayout(edit: ScaleEdit) {
    let next: CampusSpec
    try {
      next = applyScale(this.spec, edit)
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : '尺寸无效')
    }
    const expanded = expandCampus(next)
    if (expanded.bins.length !== this.geom.size) throw new HttpError(400, '这个尺寸会改变货位数量')
    for (const bin of expanded.bins) {
      if (!this.geom.has(bin.code)) throw new HttpError(400, '这个尺寸会改变货位编号')
    }
    this.db
      .prepare('INSERT INTO layout_spec (id, spec) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET spec = excluded.spec')
      .run(JSON.stringify(next))
    this.spec = next
    this.expanded = expanded
    this.geom = new Map(expanded.bins.map((bin) => [bin.code, bin]))
    return { snapshot: this.snapshot(), guide: guideFor(next, edit) }
  }

  search(query: string) {
    const bins = this.liveBins()
    return searchCampus(query, bins, this.expanded.skus)
  }

  createInbound(skuId: string, qty: number, dockCode: string | null) {
    return this.transaction(() => {
      const sku = this.requireSku(skuId)
      const stamp = this.now().toISOString()
      const id = this.nextId('IB')
      if (dockCode) {
        const dock = this.dock(dockCode)
        if (dock.hold || dock.status !== 'free') {
          this.insertOrder({ id, type: 'inbound', status: 'pending', skuId, qty, dockCode, reason: '月台占用中', stamp })
          return { order: this.one(id), snapshot: this.snapshot() }
        }
      }
      const plan = recommendPutaway(this.records(), sku, qty)
      if (!plan.ok) {
        this.insertOrder({ id, type: 'inbound', status: 'pending', skuId, qty, dockCode, reason: plan.reason, stamp })
        return { order: this.one(id), snapshot: this.snapshot() }
      }
      this.insertOrder({ id, type: 'inbound', status: 'reserved', skuId, qty, dockCode, reason: null, stamp })
      this.insertLine(id, plan.binCode, qty, 1, 'target')
      this.db.prepare("UPDATE bins SET status = 'reserved' WHERE code = ?").run(plan.binCode)
      if (dockCode) this.db.prepare("UPDATE docks SET status = 'occupied', hold = ? WHERE code = ?").run(id, dockCode)
      return { order: this.one(id), snapshot: this.snapshot() }
    })
  }

  createOutbound(skuId: string, qty: number) {
    return this.transaction(() => {
      this.requireSku(skuId)
      const stamp = this.now().toISOString()
      const id = this.nextId('OB')
      const plan = allocateOutbound(this.records(), skuId, qty)
      if (!plan.ok) {
        this.insertOrder({ id, type: 'outbound', status: 'pending', skuId, qty, dockCode: null, reason: plan.reason, stamp })
        return { order: this.one(id), snapshot: this.snapshot() }
      }
      this.insertOrder({ id, type: 'outbound', status: 'reserved', skuId, qty, dockCode: null, reason: null, stamp })
      for (const line of plan.lines) {
        this.insertLine(id, line.binCode, line.qty, line.pickSequence, 'pick')
        this.db.prepare("UPDATE bins SET status = 'reserved' WHERE code = ?").run(line.binCode)
      }
      return { order: this.one(id), snapshot: this.snapshot() }
    })
  }

  createMove(sourceBin: string, targetBin: string, qty: number) {
    return this.transaction(() => {
      const stamp = this.now().toISOString()
      const id = this.nextId('MV')
      const source = this.records().find((bin) => bin.code === sourceBin)
      const plan = applyMove(this.records(), sourceBin, targetBin, qty)
      if (!plan.ok) {
        this.insertOrder({
          id,
          type: 'move',
          status: 'pending',
          skuId: source?.skuId ?? null,
          qty,
          dockCode: null,
          reason: plan.reason,
          stamp,
          sourceBin,
          targetBin,
        })
        return { order: this.one(id), snapshot: this.snapshot() }
      }
      this.insertOrder({
        id,
        type: 'move',
        status: 'reserved',
        skuId: source?.skuId ?? null,
        qty,
        dockCode: null,
        reason: null,
        stamp,
        sourceBin,
        targetBin,
      })
      this.insertLine(id, sourceBin, qty, 1, 'source')
      this.insertLine(id, targetBin, qty, 2, 'target')
      this.db.prepare("UPDATE bins SET status = 'reserved' WHERE code = ?").run(sourceBin)
      this.db.prepare("UPDATE bins SET status = 'reserved' WHERE code = ?").run(targetBin)
      return { order: this.one(id), snapshot: this.snapshot() }
    })
  }

  confirm(id: string) {
    return this.transaction(() => {
      const order = this.orderRow(id)
      if (order.status !== 'reserved') throw new HttpError(400, '这张单据还不能确认')
      const lines = (this.linesFor([id]).get(id) ?? [])
      const stamp = this.now().toISOString()
      if (order.type === 'inbound') {
        const line = lines.find((item) => item.role === 'target')
        if (!line || !order.sku_id) throw new HttpError(400, '入库单缺少目标货位')
        const bin = this.binRow(line.binCode)
        if (bin.qty + line.qty > bin.capacity) throw new HttpError(400, '货位容量不足，无法确认入库')
        const inboundAt = bin.inbound_at ?? stamp
        this.db
          .prepare("UPDATE bins SET status = 'occupied', sku_id = ?, qty = ?, inbound_at = ? WHERE code = ?")
          .run(order.sku_id, bin.qty + line.qty, inboundAt, bin.code)
      } else if (order.type === 'outbound') {
        for (const line of lines) {
          const bin = this.binRow(line.binCode)
          const qty = bin.qty - line.qty
          if (qty < 0) throw new HttpError(400, '货位件数不足，无法确认拣货')
          if (qty === 0) {
            this.db
              .prepare("UPDATE bins SET status = 'empty', sku_id = NULL, qty = 0, inbound_at = NULL WHERE code = ?")
              .run(bin.code)
          } else {
            this.db.prepare("UPDATE bins SET status = 'occupied', qty = ? WHERE code = ?").run(qty, bin.code)
          }
        }
      } else {
        const sourceCode = order.source_bin
        const targetCode = order.target_bin
        if (!sourceCode || !targetCode) throw new HttpError(400, '移库单缺少货位')
        const held = new Set(lines.map((line) => line.binCode))
        const adjusted = this.records().map((bin) => {
          if (!held.has(bin.code) || bin.status !== 'reserved') return bin
          return { ...bin, status: bin.qty > 0 ? 'occupied' as const : 'empty' as const }
        })
        const moved = applyMove(adjusted, sourceCode, targetCode, order.qty)
        if (!moved.ok) throw new HttpError(400, moved.reason)
        for (const code of [sourceCode, targetCode]) {
          const next = moved.bins.find((bin) => bin.code === code)
          if (!next) throw new HttpError(400, '移库结果缺少货位')
          this.db
            .prepare('UPDATE bins SET status = ?, sku_id = ?, qty = ?, inbound_at = ? WHERE code = ?')
            .run(next.status, next.skuId, next.qty, next.inboundAt, code)
        }
      }
      if (order.dock_code) this.releaseDock(order.dock_code, id)
      this.db.prepare("UPDATE orders SET status = 'done', updated_at = ? WHERE id = ?").run(stamp, id)
      return { order: this.one(id), snapshot: this.snapshot() }
    })
  }

  cancel(id: string) {
    return this.transaction(() => {
      const order = this.orderRow(id)
      if (order.status !== 'reserved' && order.status !== 'pending') throw new HttpError(400, '这张单据不能取消')
      const stamp = this.now().toISOString()
      for (const line of this.linesFor([id]).get(id) ?? []) {
        const bin = this.binRow(line.binCode)
        if (bin.status !== 'reserved') continue
        const status = restoredStatus(bin.qty, false)
        this.db.prepare('UPDATE bins SET status = ? WHERE code = ?').run(status, bin.code)
      }
      if (order.dock_code) this.releaseDock(order.dock_code, id)
      this.db.prepare("UPDATE orders SET status = 'cancelled', updated_at = ? WHERE id = ?").run(stamp, id)
      return { order: this.one(id), snapshot: this.snapshot() }
    })
  }

  setVehicleStatus(code: string, status: VehicleStatus) {
    return this.transaction(() => {
      const known: VehicleStatus[] = ['transit', 'docked', 'left']
      if (!known.includes(status)) throw new HttpError(400, '车辆状态无效')
      const vehicle = this.expanded.vehicles.find((item) => item.code === code)
      if (!vehicle) throw new HttpError(404, '车辆不存在')
      const current = sql<VehicleRow>(this.db.prepare('SELECT code, status FROM vehicles WHERE code = ?').get(code))
      if (status === 'docked' && vehicle.dock) {
        const dock = this.dock(vehicle.dock)
        const hold = `vehicle:${code}`
        if (dock.hold && dock.hold !== hold) throw new HttpError(400, '月台占用中')
        this.db.prepare("UPDATE docks SET status = 'occupied', hold = ? WHERE code = ?").run(hold, vehicle.dock)
      }
      if (current.status === 'docked' && status !== 'docked' && vehicle.dock) {
        this.releaseDock(vehicle.dock, `vehicle:${code}`)
      }
      this.db.prepare('UPDATE vehicles SET status = ? WHERE code = ?').run(status, code)
      return { snapshot: this.snapshot() }
    })
  }

  private releaseDock(dockCode: string, hold: string): void {
    const dock = this.dock(dockCode)
    if (dock.hold !== hold) return
    this.db.prepare("UPDATE docks SET status = 'free', hold = NULL WHERE code = ?").run(dockCode)
  }

  private requireSku(skuId: string) {
    const sku = this.spec.skus.find((item) => item.id === skuId)
    if (!sku) throw new HttpError(400, '物料不存在')
    return sku
  }

  private dock(code: string): DockRow {
    const dock = sql<DockRow | undefined>(this.db.prepare('SELECT code, status, hold FROM docks WHERE code = ?').get(code))
    if (!dock) throw new HttpError(400, '月台不存在')
    return dock
  }

  private binRow(code: string): BinRow {
    const bin = sql<BinRow | undefined>(
      this.db.prepare('SELECT code, status, sku_id, qty, capacity, inbound_at FROM bins WHERE code = ?').get(code),
    )
    if (!bin) throw new HttpError(400, '货位不存在')
    return bin
  }

  private orderRow(id: string): OrderRow {
    const order = sql<OrderRow | undefined>(
      this.db
        .prepare(
          'SELECT id, type, status, sku_id, qty, dock_code, source_bin, target_bin, reason, created_at, updated_at FROM orders WHERE id = ?',
        )
        .get(id),
    )
    if (!order) throw new HttpError(404, '单据不存在')
    return order
  }

  private one(id: string): OrderView {
    const order = this.orderViews().find((item) => item.id === id)
    if (!order) throw new HttpError(404, '单据不存在')
    return order
  }

  private nextId(prefix: string): string {
    const now = this.now()
    const day = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
    const like = `${prefix}${day}-%`
    const row = sql<{ count: number }>(this.db.prepare('SELECT COUNT(*) AS count FROM orders WHERE id LIKE ?').get(like))
    return `${prefix}${day}-${String(row.count + 1).padStart(3, '0')}`
  }

  private insertOrder(input: {
    id: string
    type: OrderType
    status: OrderStatus
    skuId: string | null
    qty: number
    dockCode: string | null
    reason: string | null
    stamp: string
    sourceBin?: string
    targetBin?: string
  }): void {
    this.db
      .prepare(
        'INSERT INTO orders (id, type, status, sku_id, qty, dock_code, source_bin, target_bin, reason, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        input.id,
        input.type,
        input.status,
        input.skuId,
        input.qty,
        input.dockCode,
        input.sourceBin ?? null,
        input.targetBin ?? null,
        input.reason,
        input.stamp,
        input.stamp,
      )
  }

  private insertLine(orderId: string, binCode: string, qty: number, sequence: number, role: OrderLineView['role']): void {
    this.db
      .prepare('INSERT INTO order_lines (order_id, bin_code, qty, pick_sequence, role) VALUES (?, ?, ?, ?, ?)')
      .run(orderId, binCode, qty, sequence, role)
  }
}

