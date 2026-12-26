import { readFileSync } from 'node:fs'
import Fastify, { type FastifyInstance } from 'fastify'
import { expandCampus, parseSpec, type ScaleAddress, type ScaleLevel, type VehicleStatus } from '@yard-twin/domain'
import { HttpError, Store } from './store.ts'

export interface AppOptions {
  dbPath: string
  specPath: string
  now?: () => Date
}

export interface YardApp {
  app: FastifyInstance
  store: Store
}

function readBody(body: unknown): Record<string, unknown> {
  if (typeof body === 'object' && body !== null) return body as Record<string, unknown>
  return {}
}

function readQty(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new HttpError(400, '件数必须是正整数')
  }
  return value
}

const SCALE_LEVELS: ScaleLevel[] = ['park', 'warehouse', 'zone', 'aisle', 'rack', 'level', 'bin']

function readOptional(source: Record<string, unknown>, key: string): string | undefined {
  const value = source[key]
  if (typeof value !== 'string' || value.length === 0) return undefined
  return value
}

function readAddress(source: Record<string, unknown>): ScaleAddress {
  const level = source.level
  if (typeof level !== 'string' || !SCALE_LEVELS.includes(level as ScaleLevel)) {
    throw new HttpError(400, '请选择园区到货位之间的一级')
  }
  return {
    level: level as ScaleLevel,
    warehouse: readOptional(source, 'warehouse'),
    zone: readOptional(source, 'zone'),
    aisle: readOptional(source, 'aisle'),
    rack: readOptional(source, 'rack'),
    bin: readOptional(source, 'bin'),
  }
}

export function createApp(options: AppOptions): YardApp {
  const spec = parseSpec(JSON.parse(readFileSync(options.specPath, 'utf8')))
  const store = new Store(options.dbPath, spec, expandCampus(spec), options.now ?? (() => new Date()))
  const app = Fastify({ logger: false })
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof HttpError) {
      reply.code(error.status).send({ error: error.message })
      return
    }
    reply.code(500).send({ error: '服务内部错误' })
  })

  app.get('/api/health', async () => ({ ok: true }))
  app.get('/api/snapshot', async () => store.snapshot())
  app.get('/api/search', async (request) => {
    const query = request.query as { q?: string }
    return store.search(query.q ?? '')
  })
  app.get('/api/scale', async (request) => {
    const query = request.query as ScaleAddress & { level?: string }
    return store.scaleGuide(readAddress(query as unknown as Record<string, unknown>))
  })
  app.post('/api/scale', async (request) => {
    const body = readBody(request.body)
    const value = body.value
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new HttpError(400, '尺寸必须是数字')
    if (typeof body.field !== 'string' || body.field.length === 0) throw new HttpError(400, '请选择尺寸项')
    return store.applyLayout({ ...readAddress(body), field: body.field, value })
  })
  app.post('/api/orders/inbound', async (request) => {
    const body = readBody(request.body)
    if (typeof body.skuId !== 'string' || body.skuId.length === 0) throw new HttpError(400, '请选择物料')
    const dockCode = body.dockCode == null || body.dockCode === '' ? null : String(body.dockCode)
    return store.createInbound(body.skuId, readQty(body.qty), dockCode)
  })
  app.post('/api/orders/outbound', async (request) => {
    const body = readBody(request.body)
    if (typeof body.skuId !== 'string' || body.skuId.length === 0) throw new HttpError(400, '请选择物料')
    return store.createOutbound(body.skuId, readQty(body.qty))
  })
  app.post('/api/orders/move', async (request) => {
    const body = readBody(request.body)
    if (typeof body.sourceBin !== 'string' || typeof body.targetBin !== 'string') {
      throw new HttpError(400, '请填写源货位和目标货位')
    }
    return store.createMove(body.sourceBin, body.targetBin, readQty(body.qty))
  })
  app.post('/api/orders/:id/confirm', async (request) => store.confirm((request.params as { id: string }).id))
  app.post('/api/orders/:id/cancel', async (request) => store.cancel((request.params as { id: string }).id))
  app.post('/api/vehicles/:code/status', async (request) => {
    const params = request.params as { code: string }
    const body = readBody(request.body)
    return store.setVehicleStatus(params.code, String(body.status ?? '') as VehicleStatus)
  })

  return { app, store }
}
