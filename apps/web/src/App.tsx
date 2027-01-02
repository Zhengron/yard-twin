import type { StatusFilter } from './scene/statusFilter.ts'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import type { ForkFrame, ForkMotion, OrderView, ScaleLevel, SearchHit, SizeGuide, Snapshot, VehicleStatus } from '@yard-twin/domain'
import { getScale, getSnapshot, postInbound, postMove, postOrderAction, postOutbound, postScale, postVehicle, search } from './api.ts'
import { SidePanel, TopBar, Tree } from './panels/Panels.tsx'
import { defaultScaleLevel, SCALE_TABS, scaleTabAddress } from './scaleAddress.ts'
import type { Selection } from './selection.ts'
import { buildForkJob } from './scene/forkliftDrive.ts'
import { YardScene } from './scene/Yard.tsx'
import { canZoom, ZOOM_LEVELS, type ZoomLevel } from './scene/goal.ts'

interface ForkJobState {
  orderId: string
  vehicleCode: string
  frames: ForkFrame[]
  startedAt: number
}

export function App() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [selection, setSelection] = useState<Selection>({ kind: 'warehouse', code: 'WH01' })
  const [interior, setInterior] = useState<string | null>('WH01')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [searchError, setSearchError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [skuId, setSkuId] = useState('FG-BOX')
  const [qty, setQty] = useState('10')
  const [dockCode, setDockCode] = useState('')
  const [sourceBin, setSourceBin] = useState('')
  const [targetBin, setTargetBin] = useState('')
  const [zoom, setZoom] = useState<ZoomLevel | null>(null)
  const [zoomTick, setZoomTick] = useState(0)
  const [scaleLevel, setScaleLevel] = useState<ScaleLevel>('park')
  const [guide, setGuide] = useState<SizeGuide | null>(null)
  const [job, setJob] = useState<ForkJobState | null>(null)
  const [motion, setMotion] = useState<ForkMotion>('idle')
  const [hiddenBins, setHiddenBins] = useState<string[]>([])
  const snapshotRef = useRef(snapshot)
  const jobRef = useRef(job)
  const finishing = useRef(false)
  snapshotRef.current = snapshot
  jobRef.current = job

  const refresh = useCallback(async () => {
    const next = await getSnapshot()
    setSnapshot(next)
    setLoadError(null)
    return next
  }, [])

  useEffect(() => {
    refresh().catch((error: unknown) => {
      setLoadError(error instanceof Error ? error.message : '无法连接接口')
    })
  }, [refresh])

  const selectionKey = JSON.stringify(selection)
  useEffect(() => {
    setScaleLevel(defaultScaleLevel(selection))
    setZoom(null)
  }, [selectionKey, selection])

  useEffect(() => {
    if (!snapshot) return
    const address = scaleTabAddress(selection, scaleLevel)
    if (!address) {
      setGuide(null)
      return
    }
    let cancel = false
    getScale(address)
      .then((next) => {
        if (!cancel) setGuide(next)
      })
      .catch((error: unknown) => {
        if (!cancel) setMessage(error instanceof Error ? error.message : '尺寸说明读取失败')
      })
    return () => {
      cancel = true
    }
  }, [snapshot, selection, scaleLevel])

  function focusHit(hit: SearchHit) {
    setHits([])
    setSearchError(null)
    if (hit.kind === 'warehouse') {
      setInterior(null)
      setSelection({ kind: 'warehouse', code: hit.warehouse })
      return
    }
    setInterior(hit.warehouse)
    if (hit.kind === 'rack') setSelection({ kind: 'rack', code: hit.code })
    else setSelection({ kind: 'bin', code: hit.code })
  }

  async function runSearch(value: string) {
    setQuery(value)
    try {
      const result = await search(value)
      setHits(result.hits)
      setSearchError(result.error)
      if (result.hits.length === 1) focusHit(result.hits[0]!)
    } catch (error) {
      setSearchError(error instanceof Error ? error.message : '寻址失败')
    }
  }

  function enter(code: string) {
    setInterior(code)
    setSelection({ kind: 'warehouse', code })
  }

  function leave() {
    setInterior(null)
    setSelection({ kind: 'park' })
  }

  async function run(task: () => Promise<{ snapshot: Snapshot; order?: OrderView }>) {
    setBusy(true)
    setMessage(null)
    try {
      const result = await task()
      setSnapshot(result.snapshot)
      if (result.order) {
        setSelection({ kind: 'order', id: result.order.id })
        const line = result.order.lines[0]
        if (line) {
          const bin = result.snapshot.bins.find((item) => item.code === line.binCode)
          if (bin) setInterior(bin.warehouse)
        }
        setMessage(result.order.reason ?? `${result.order.id} ${result.order.status === 'reserved' ? '已预约' : '已记下'}`)
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '操作失败')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!snapshot || !job || finishing.current) return
    const order = snapshot.orders.find((item) => item.id === job.orderId)
    if (!order || order.status !== 'reserved') {
      setJob(null)
      setMotion('idle')
      setHiddenBins([])
    }
  }, [snapshot, job])

  const finishFork = useCallback(async () => {
    const current = jobRef.current
    if (!current || finishing.current) return
    const order = snapshotRef.current?.orders.find((item) => item.id === current.orderId)
    if (!order || order.status !== 'reserved') {
      setJob(null)
      setMotion('idle')
      setHiddenBins([])
      return
    }
    finishing.current = true
    setJob(null)
    setMotion('idle')
    setHiddenBins([])
    setBusy(true)
    setMessage(null)
    try {
      const result = await postOrderAction(current.orderId, 'confirm')
      setSnapshot(result.snapshot)
      if (result.order) setSelection({ kind: 'order', id: result.order.id })
      setMessage('叉车已完成，库存已确认')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '确认失败')
    } finally {
      setBusy(false)
      finishing.current = false
    }
  }, [])

  function startFork(order: OrderView) {
    if (!snapshot || job || finishing.current) return
    const plan = buildForkJob(snapshot, order)
    if (!plan.ok) {
      setMessage(plan.reason)
      return
    }
    const line = order.lines[0]
    if (line) {
      const bin = snapshot.bins.find((item) => item.code === line.binCode)
      if (bin) setInterior(bin.warehouse)
    }
    setSelection({ kind: 'vehicle', code: plan.vehicleCode })
    setMotion('idle')
    setHiddenBins([])
    setMessage(null)
    setJob({
      orderId: order.id,
      vehicleCode: plan.vehicleCode,
      frames: plan.frames,
      startedAt: performance.now(),
    })
  }

  function parsedQty(): number | null {
    const value = Number(qty)
    if (!Number.isInteger(value) || value <= 0) {
      setMessage('件数必须是正整数')
      return null
    }
    return value
  }

  function applyScale(field: string, value: number) {
    const address = scaleTabAddress(selection, scaleLevel)
    if (!address) return
    if (!Number.isFinite(value)) {
      setMessage('尺寸必须是数字')
      return
    }
    setBusy(true)
    setMessage(null)
    postScale({ ...address, field, value })
      .then((result) => {
        setSnapshot(result.snapshot)
        setGuide(result.guide)
        setMessage(`${result.guide.levelLabel}已更新为可放入现状的尺寸`)
      })
      .catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : '尺寸没有改成')
      })
      .finally(() => setBusy(false))
  }

  function submitInbound(event: FormEvent) {
    event.preventDefault()
    const count = parsedQty()
    if (count == null) return
    void run(() => postInbound({ skuId, qty: count, dockCode: dockCode || null }))
  }

  function submitOutbound(event: FormEvent) {
    event.preventDefault()
    const count = parsedQty()
    if (count == null) return
    void run(() => postOutbound({ skuId, qty: count }))
  }

  function submitMove(event: FormEvent) {
    event.preventDefault()
    const count = parsedQty()
    if (count == null) return
    void run(() => postMove({ sourceBin: sourceBin.trim(), targetBin: targetBin.trim(), qty: count }))
  }

  if (!snapshot) {
    return (
      <main className="boot">
        <h1>数智物流</h1>
        <p>{loadError ?? '正在读取临港示例园区…'}</p>
      </main>
    )
  }

  return (
    <div className="app">
      <TopBar
        snapshot={snapshot}
        query={query}
        hits={hits}
        searchError={searchError}
        onQuery={setQuery}
        onSearch={(value) => void runSearch(value)}
        onFocusHit={focusHit}
      />
      <div className="body">
        <Tree
          snapshot={snapshot}
          selection={selection}
          onPark={leave}
          onWarehouse={(code) => {
            setInterior(null)
            setSelection({ kind: 'warehouse', code })
          }}
          onZone={(warehouse, zone) => {
            setInterior(warehouse)
            setSelection({ kind: 'zone', warehouse, zone })
          }}
          onAisle={(warehouse, zone, aisle) => {
            setInterior(warehouse)
            setSelection({ kind: 'aisle', warehouse, zone, aisle })
          }}
        />
        <div className="viewport">
          <div className="scene-heading" aria-live="polite">
            <span><i className="live-dot" aria-hidden="true" />空间视图 / {interior ?? snapshot.park.code}</span>
            <strong>{interior ? snapshot.warehouses.find(item => item.code === interior)?.name : snapshot.park.name}</strong>
            <small>拖动旋转 · 滚轮缩放 · 点击定位</small>
          </div>
          {interior ? (
            <button type="button" className="back" onClick={leave}>
              返回园区
            </button>
          ) : null}
          <YardScene
            snapshot={snapshot}
            selection={selection}
            interior={interior}
            zoom={zoom}
            zoomTick={zoomTick}
            statusFilter={statusFilter}
            fork={job ? { vehicleCode: job.vehicleCode, frames: job.frames, startedAt: job.startedAt, hidden: hiddenBins } : null}
            onSelect={setSelection}
            onEnter={enter}
            onClear={() => setSelection({ kind: 'park' })}
            onForkPhase={setMotion}
            onForkHide={setHiddenBins}
            onForkDone={() => void finishFork()}
          />
          <div className="zoom-bar">
            {ZOOM_LEVELS.map((item) => (
              <button
                type="button"
                key={item.level}
                className={zoom === item.level ? 'on' : 'ghost'}
                disabled={!canZoom(selection, interior, item.level)}
                onClick={() => {
                  setZoom(item.level)
                  setZoomTick((tick) => tick + 1)
                }}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="legend" role="group" aria-label="货位状态筛选">
            {([['all', '全部'], ['empty', '空'], ['occupied', '有货'], ['reserved', '预约'], ['locked', '锁定'], ['pick', '拣货']] as const).map(([value, label]) => (
              <button key={value} type="button" className={statusFilter === value ? 'on' : 'ghost'}
                aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>
                <i className={value} />{label}
              </button>
            ))}
          </div>
          <p className="credit">
            道具模型{' '}
            <a href="https://huggingface.co/datasets/nvidia/simready-assets">NVIDIA SimReady</a>
            ，CC BY 4.0。浏览器版{' '}
            <a href="https://huggingface.co/datasets/codepawl/simready-glb">simready-glb</a>
            。月台旁木箱/托盘点缀{' '}
            <a href="https://polyfork.dev/">Polyfork</a>
            （<a href="https://polyfork.dev/licensing">许可</a>，商用 OK，禁素材包再分发）
          </p>
        </div>
        <SidePanel
          snapshot={snapshot}
          selection={selection}
          interior={interior}
          busy={busy}
          message={message}
          skuId={skuId}
          qty={qty}
          dockCode={dockCode}
          sourceBin={sourceBin}
          targetBin={targetBin}
          onSku={setSkuId}
          onQty={setQty}
          onDock={setDockCode}
          onSource={setSourceBin}
          onTarget={setTargetBin}
          onUseSource={() => {
            if (selection.kind === 'bin') setSourceBin(selection.code)
          }}
          onUseTarget={() => {
            if (selection.kind === 'bin') setTargetBin(selection.code)
          }}
          onEnter={enter}
          onLeave={leave}
          onVehicle={(code, status: VehicleStatus) => void run(() => postVehicle(code, status))}
          onInbound={submitInbound}
          onOutbound={submitOutbound}
          onMove={submitMove}
          onOpenOrder={(order) => {
            setSelection({ kind: 'order', id: order.id })
            const line = order.lines[0]
            if (!line) return
            const bin = snapshot.bins.find((item) => item.code === line.binCode)
            if (bin) setInterior(bin.warehouse)
          }}
          onConfirm={(id) => void run(() => postOrderAction(id, 'confirm'))}
          onCancel={(id) => void run(() => postOrderAction(id, 'cancel'))}
          onFork={startFork}
          forkOrderId={job?.orderId ?? null}
          forkMotion={motion}
          forkVehicle={job?.vehicleCode ?? null}
          guide={guide}
          scaleLevel={scaleLevel}
          scaleEnabled={Object.fromEntries(SCALE_TABS.map((tab) => [tab.level, scaleTabAddress(selection, tab.level) != null])) as Record<ScaleLevel, boolean>}
          onScaleLevel={setScaleLevel}
          onApplyScale={applyScale}
        />
      </div>
    </div>
  )
}
