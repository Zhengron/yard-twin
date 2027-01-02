import { useEffect, useState, type FormEvent } from 'react'
import type { ForkMotion, OrderView, ScaleLevel, SearchHit, SizeGuide, Snapshot, VehicleStatus } from '@yard-twin/domain'
import { FORK_MOTION_LABEL } from '@yard-twin/domain'
import { SCALE_TABS } from '../scaleAddress.ts'
import type { Selection } from '../selection.ts'

const ORDER_TYPE = { inbound: '入库', outbound: '出库', move: '移库' } as const
const ORDER_STATUS = { pending: '待处理', reserved: '待确认', done: '完成', cancelled: '已取消' } as const
const BIN_STATUS = { empty: '空', occupied: '有货', reserved: '预约', locked: '锁定' } as const
const DOCK_STATUS = { free: '空闲', occupied: '占用', reserved: '预约' } as const
const VEHICLE_STATUS = { transit: '在途', docked: '靠台', left: '离开' } as const

export function TopBar({
  snapshot,
  query,
  hits,
  searchError,
  onQuery,
  onSearch,
  onFocusHit,
}: {
  snapshot: Snapshot
  query: string
  hits: SearchHit[]
  searchError: string | null
  onQuery: (value: string) => void
  onSearch: (value: string) => void
  onFocusHit: (hit: SearchHit) => void
}) {
  const kpi = snapshot.kpi
  return (
    <header className="top">
      <div className="brand">
        <svg className="brand-icon" viewBox="0 0 40 40" fill="none" aria-hidden="true">
          <path d="M20 2 37 11 20 20 3 11Z" fill="#87f5df"/>
          <path d="M3 15 18 23V38L3 30Z" fill="#22afb8"/>
          <path d="M37 15 22 23V38L37 30Z" fill="#5fd4ff"/>
          <path d="m11 7 17 9" stroke="#102c44" strokeWidth="2"/>
        </svg>
        <div>
          <strong>数智物流</strong>
          <em>{snapshot.park.name} · DIGITAL TWIN</em>
        </div>
      </div>
      <form
        className="search"
        onSubmit={(event) => {
          event.preventDefault()
          const field = event.currentTarget.querySelector('input')
          onSearch(field?.value ?? '')
        }}
      >
        <input
          value={query}
          placeholder="货位全码、货架、仓库或物料"
          onChange={(event) => onQuery(event.target.value)}
          aria-label="寻址"
        />
        <button type="submit">寻址</button>
        {hits.length > 0 || searchError ? (
          <div className="hits">
            {searchError ? <p>{searchError}</p> : null}
            {hits.map((hit) => (
              <button type="button" key={`${hit.kind}-${hit.code}-${hit.label}`} onClick={() => onFocusHit(hit)}>
                {hit.label}
              </button>
            ))}
          </div>
        ) : null}
      </form>
      <div className="kpis">
        <span>货位 <strong>{kpi.total}</strong></span>
        <span>有货 <strong>{kpi.occupied}</strong></span>
        <span>空闲 <strong>{kpi.empty}</strong></span>
        <span>锁定 <strong>{kpi.locked}</strong></span>
        <span>今日入库 <strong>{kpi.inboundToday}</strong></span>
        <span>今日出库 <strong>{kpi.outboundToday}</strong></span>
        <span>月台占用 <strong>{kpi.docksOccupied}</strong></span>
      </div>
    </header>
  )
}

export function Tree({
  snapshot,
  selection,
  onPark,
  onWarehouse,
  onZone,
  onAisle,
}: {
  snapshot: Snapshot
  selection: Selection
  onPark: () => void
  onWarehouse: (code: string) => void
  onZone: (warehouse: string, zone: string) => void
  onAisle: (warehouse: string, zone: string, aisle: string) => void
}) {
  return (
    <nav className="tree" aria-label="园区导航">
      <h2 className="nav-title">空间导航 <small>SPACE EXPLORER</small></h2>
      <button type="button" className={selection.kind === 'park' ? 'on' : ''} onClick={onPark}>
        {snapshot.park.code} {snapshot.park.name}
      </button>
      {snapshot.warehouses.map((warehouse) => {
        const whBins = snapshot.bins.filter((bin) => bin.warehouse === warehouse.code)
        const whOcc = whBins.filter((bin) => bin.status === 'occupied').length
        return (
        <div key={warehouse.code} className="branch">
          <button
            type="button"
            className={`branch-btn${selection.kind === 'warehouse' && selection.code === warehouse.code ? ' on' : ''}`}
            onClick={() => onWarehouse(warehouse.code)}
          >
            <span>{warehouse.code} {warehouse.name}</span>
            <small className="branch-stat">{whOcc}/{whBins.length}</small>
          </button>
          {warehouse.zones.map((zone) => (
            <div key={zone.code} className="zone">
              <button
                type="button"
                className={selection.kind === 'zone' && selection.warehouse === warehouse.code && selection.zone === zone.code ? 'on' : ''}
                onClick={() => onZone(warehouse.code, zone.code)}
              >
                {zone.code} {zone.name}
              </button>
              {zone.aisles.map((aisle) => {
                const on =
                  selection.kind === 'aisle' &&
                  selection.warehouse === warehouse.code &&
                  selection.zone === zone.code &&
                  selection.aisle === aisle
                return (
                  <button type="button" key={aisle} className={on ? 'on' : ''} onClick={() => onAisle(warehouse.code, zone.code, aisle)}>
                    {aisle} 巷
                  </button>
                )
              })}
            </div>
          ))}
        </div>
        )
      })}
    </nav>
  )
}

function OrderList({
  orders,
  busy,
  forkOrderId,
  forkMotion,
  onOpen,
  onConfirm,
  onCancel,
  onFork,
}: {
  orders: OrderView[]
  busy: boolean
  forkOrderId: string | null
  forkMotion: ForkMotion
  onOpen: (order: OrderView) => void
  onConfirm: (id: string) => void
  onCancel: (id: string) => void
  onFork: (order: OrderView) => void
}) {
  return (
    <div className="orders">
      <h3>最近单据</h3>
      {orders.slice(0, 8).map((order) => (
        <article key={order.id} className={`order-card order-${order.status}`}>
          <button type="button" className="order-summary" onClick={() => onOpen(order)}>
            <div className="order-head">
              <b>
                <em className={`order-type type-${order.type}`}>{ORDER_TYPE[order.type]}</em> {order.id}
              </b>
              <span className={`order-badge status-${order.status}`}>{ORDER_STATUS[order.status]}</span>
            </div>
            <span className="order-meta">
              {order.skuId ?? '—'} · {order.qty} 件
            </span>
          </button>
          {order.reason ? <p>{order.reason}</p> : null}
          {order.status === 'reserved' || order.status === 'pending' ? (
            <div className="row">
              {order.status === 'reserved' ? (
                <button type="button" disabled={busy || forkOrderId !== null} onClick={() => onFork(order)}>
                  {order.type === 'inbound' ? '置货' : '取货'}
                </button>
              ) : null}
              {forkOrderId === order.id ? <span>{FORK_MOTION_LABEL[forkMotion]}</span> : null}
              {order.status === 'reserved' ? (
                <button type="button" disabled={busy || forkOrderId !== null} onClick={() => onConfirm(order.id)}>
                  确认
                </button>
              ) : null}
              <button type="button" className="ghost" disabled={busy} onClick={() => onCancel(order.id)}>
                取消
              </button>
            </div>
          ) : null}
        </article>
      ))}
    </div>
  )
}

export function SidePanel({
  snapshot,
  selection,
  interior,
  busy,
  message,
  skuId,
  qty,
  dockCode,
  sourceBin,
  targetBin,
  onSku,
  onQty,
  onDock,
  onSource,
  onTarget,
  onUseSource,
  onUseTarget,
  onEnter,
  onLeave,
  onVehicle,
  onInbound,
  onOutbound,
  onMove,
  onOpenOrder,
  onConfirm,
  onCancel,
  onFork,
  forkOrderId,
  forkMotion,
  forkVehicle,
  guide,
  scaleLevel,
  scaleEnabled,
  onScaleLevel,
  onApplyScale,
}: {
  snapshot: Snapshot
  selection: Selection
  interior: string | null
  busy: boolean
  message: string | null
  skuId: string
  qty: string
  dockCode: string
  sourceBin: string
  targetBin: string
  onSku: (value: string) => void
  onQty: (value: string) => void
  onDock: (value: string) => void
  onSource: (value: string) => void
  onTarget: (value: string) => void
  onUseSource: () => void
  onUseTarget: () => void
  onEnter: (code: string) => void
  onLeave: () => void
  onVehicle: (code: string, status: VehicleStatus) => void
  onInbound: (event: FormEvent) => void
  onOutbound: (event: FormEvent) => void
  onMove: (event: FormEvent) => void
  onOpenOrder: (order: OrderView) => void
  onConfirm: (id: string) => void
  onCancel: (id: string) => void
  onFork: (order: OrderView) => void
  forkOrderId: string | null
  forkMotion: ForkMotion
  forkVehicle: string | null
  guide: SizeGuide | null
  scaleLevel: ScaleLevel
  scaleEnabled: Record<ScaleLevel, boolean>
  onScaleLevel: (level: ScaleLevel) => void
  onApplyScale: (field: string, value: number) => void
}) {
  const warehouse = snapshot.warehouses.find((item) => item.code === (selection.kind === 'warehouse' ? selection.code : interior))
  const warehouseBins = warehouse ? snapshot.bins.filter((item) => item.warehouse === warehouse.code) : []
  const warehouseOccupied = warehouseBins.filter((item) => item.status === 'occupied').length
  const bin = selection.kind === 'bin' ? snapshot.bins.find((item) => item.code === selection.code) : undefined
  const rack = selection.kind === 'rack' ? snapshot.racks.find((item) => item.code === selection.code) : undefined
  const dock = selection.kind === 'dock' ? snapshot.docks.find((item) => item.code === selection.code) : undefined
  const vehicle = selection.kind === 'vehicle' ? snapshot.vehicles.find((item) => item.code === selection.code) : undefined
  const sku = bin?.skuId ? snapshot.skus.find((item) => item.id === bin.skuId) : undefined

  return (
    <aside className="side">
      {message ? <p className="message" role="status">{message}</p> : null}
      <section className="dossier">
        <h2>档案</h2>
        {bin ? (
          <>
            <p className="code">{bin.code}</p>
            <div className="capacity-meter">
              <label htmlFor="bin-capacity">货位容量 <strong>{bin.qty} / {bin.capacity} 件</strong></label>
              <meter id="bin-capacity" min={0} max={bin.capacity} value={bin.qty} aria-label="当前货位容量" />
            </div>
            <dl>
              <div>
                <dt>状态</dt>
                <dd>{BIN_STATUS[bin.status]}</dd>
              </div>
              <div>
                <dt>物料</dt>
                <dd>{sku ? `${sku.id} ${sku.name}` : '—'}</dd>
              </div>
              <div>
                <dt>入库时间</dt>
                <dd>{bin.inboundAt ? bin.inboundAt.replace('T', ' ').slice(0, 16) : '—'}</dd>
              </div>
            </dl>
            <div className="row">
              <button type="button" onClick={onUseSource}>
                设为移出
              </button>
              <button type="button" className="ghost" onClick={onUseTarget}>
                设为移入
              </button>
            </div>
          </>
        ) : null}
        {rack ? <p className="code">{rack.code}</p> : null}
        {selection.kind === 'aisle' ? (
          <p className="code">
            {selection.warehouse}-{selection.zone}-{selection.aisle} 巷
          </p>
        ) : null}
        {warehouse && (selection.kind === 'warehouse' || interior) ? (
          <>
            <div className="row">
              <p>
                {warehouse.code} {warehouse.name}
              </p>
              {interior === warehouse.code ? (
                <button type="button" className="ghost" onClick={onLeave}>
                  返回园区
                </button>
              ) : (
                <button type="button" onClick={() => onEnter(warehouse.code)}>
                  进入仓库
                </button>
              )}
            </div>
            {!bin && warehouseBins.length > 0 ? (
              <div className="capacity-meter compact">
                <label htmlFor="wh-occupancy">
                  仓内占用率{' '}
                  <strong>
                    {warehouseOccupied} / {warehouseBins.length} ({Math.round((warehouseOccupied / warehouseBins.length) * 100)}%)
                  </strong>
                </label>
                <meter id="wh-occupancy" min={0} max={warehouseBins.length} value={warehouseOccupied} aria-label="仓内占用率" />
              </div>
            ) : null}
          </>
        ) : null}
        {dock ? (
          <p>
            {dock.name} · {DOCK_STATUS[dock.status]}
            {dock.hold ? ` · ${dock.hold}` : ''}
          </p>
        ) : null}
        {vehicle ? (
          <div>
            <p>
              {vehicle.name} · {VEHICLE_STATUS[vehicle.status]} · {forkVehicle === vehicle.code ? FORK_MOTION_LABEL[forkMotion] : '待命'}
            </p>
            <div className="row">
              {(['transit', 'docked', 'left'] as const).map((status) => (
                <button type="button" key={status} className="ghost" disabled={busy} onClick={() => onVehicle(vehicle.code, status)}>
                  {VEHICLE_STATUS[status]}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {selection.kind === 'park' ? <p>点仓库看外立面，双击或「进入仓库」后可点选货位。滚轮可从园区缩放到货位。</p> : null}
      </section>

      <details className="dimensions" key={selection.kind} open={bin || rack ? true : undefined}>
        <summary>空间尺寸</summary>
        <ScaleCard guide={guide} level={scaleLevel} enabled={scaleEnabled} busy={busy} onLevel={onScaleLevel} onApply={onApplyScale} />
      </details>

      <section>
        <h3>库存作业</h3>
        <div className="form">
          <select value={skuId} onChange={(event) => onSku(event.target.value)} aria-label="物料">
            {snapshot.skus.map((item) => (
              <option key={item.id} value={item.id}>
                {item.id} {item.name}
              </option>
            ))}
          </select>
          <label className="qty-field">作业件数<input value={qty} onChange={(event) => onQty(event.target.value)} inputMode="numeric" aria-label="件数" /></label>
        </div>
      </section>

      <section>
        <h3>入库</h3>
        <form onSubmit={onInbound} className="form">
          <select value={dockCode} onChange={(event) => onDock(event.target.value)} aria-label="月台">
            <option value="">不指定月台</option>
            {snapshot.docks.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
          </select>
          <button type="submit" disabled={busy}>
            推荐货位
          </button>
        </form>
      </section>

      <section>
        <h3>出库</h3>
        <form onSubmit={onOutbound} className="form">
          <button type="submit" disabled={busy}>
            按上方物料分配拣货
          </button>
        </form>
      </section>

      <section>
        <h3>移库</h3>
        <form onSubmit={onMove} className="form">
          <input value={sourceBin} onChange={(event) => onSource(event.target.value)} placeholder="源货位" aria-label="源货位" />
          <input value={targetBin} onChange={(event) => onTarget(event.target.value)} placeholder="目标货位" aria-label="目标货位" />
          <button type="submit" disabled={busy}>
            预约移库
          </button>
        </form>
      </section>

      <OrderList
        orders={snapshot.orders}
        busy={busy}
        forkOrderId={forkOrderId}
        forkMotion={forkMotion}
        onOpen={onOpenOrder}
        onConfirm={onConfirm}
        onCancel={onCancel}
        onFork={onFork}
      />
    </aside>
  )
}

export function ScaleCard({
  guide,
  level,
  enabled,
  busy,
  onLevel,
  onApply,
}: {
  guide: SizeGuide | null
  level: ScaleLevel
  enabled: Record<ScaleLevel, boolean>
  busy: boolean
  onLevel: (level: ScaleLevel) => void
  onApply: (field: string, value: number) => void
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!guide) return
    const next: Record<string, string> = {}
    for (const field of guide.fields) next[field.key] = String(field.value)
    setDrafts(next)
  }, [guide])

  return (
    <section className="scale">

      <div className="scale-tabs">
        {SCALE_TABS.map((tab) => (
          <button
            type="button"
            key={tab.level}
            className={level === tab.level ? 'on' : 'ghost'}
            disabled={!enabled[tab.level]}
            onClick={() => onLevel(tab.level)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {guide ? (
        <>
          <p className="scale-title">{guide.title}</p>
          <p className="norm">{guide.norm}</p>
          {guide.fields.map((field) => (
            <div key={field.key} className="size-field">
              <div className="size-head">
                <strong>{field.label}</strong>
                <span>
                  现 {field.value} 米 · 推荐 {field.recommended} 米 · 缺省 {field.fallback} 米
                </span>
              </div>
              <p>{field.peerNote}</p>
              <div className="row">
                {field.scales.map((stop) => (
                  <button
                    type="button"
                    key={stop.tier}
                    className="ghost"
                    disabled={busy}
                    onClick={() => onApply(field.key, stop.value)}
                  >
                    {stop.label} {stop.value}
                  </button>
                ))}
              </div>
              <form
                className="row"
                onSubmit={(event) => {
                  event.preventDefault()
                  const value = Number(drafts[field.key])
                  onApply(field.key, value)
                }}
              >
                <input
                  aria-label={field.label}
                  inputMode="decimal"
                  min={field.min}
                  max={field.max}
                  step={field.max - field.min > 20 ? 1 : 0.05}
                  value={drafts[field.key] ?? ''}
                  onChange={(event) => setDrafts((current) => ({ ...current, [field.key]: event.target.value }))}
                />
                <button type="submit" disabled={busy}>
                  应用尺寸
                </button>
              </form>
            </div>
          ))}
        </>
      ) : (
        <p>这一级还没有可调的对象。先在左侧或场景里选中它。</p>
      )}
    </section>
  )
}
