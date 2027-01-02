import type { OrderView, ScaleAddress, ScaleEdit, SearchHit, SizeGuide, Snapshot, VehicleStatus } from '@yard-twin/domain'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  let data: (T & { error?: string }) | null = null
  try {
    data = (await response.json()) as T & { error?: string }
  } catch {
    data = null
  }
  if (!response.ok) throw new Error(data?.error ?? `请求失败 (${response.status})`)
  if (data === null) throw new Error('服务返回格式无效')
  return data
}

export function getSnapshot(): Promise<Snapshot> {
  return request('/api/snapshot')
}

export function search(q: string): Promise<{ hits: SearchHit[]; error: string | null }> {
  return request(`/api/search?q=${encodeURIComponent(q)}`)
}

export function postInbound(body: { skuId: string; qty: number; dockCode: string | null }) {
  return request<{ order: OrderView; snapshot: Snapshot }>('/api/orders/inbound', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function postOutbound(body: { skuId: string; qty: number }) {
  return request<{ order: OrderView; snapshot: Snapshot }>('/api/orders/outbound', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function postMove(body: { sourceBin: string; targetBin: string; qty: number }) {
  return request<{ order: OrderView; snapshot: Snapshot }>('/api/orders/move', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function postOrderAction(id: string, action: 'confirm' | 'cancel') {
  return request<{ order: OrderView; snapshot: Snapshot }>(`/api/orders/${id}/${action}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  })
}

function scaleQuery(address: ScaleAddress): string {
  const params = new URLSearchParams()
  params.set('level', address.level)
  if (address.warehouse) params.set('warehouse', address.warehouse)
  if (address.zone) params.set('zone', address.zone)
  if (address.aisle) params.set('aisle', address.aisle)
  if (address.rack) params.set('rack', address.rack)
  if (address.bin) params.set('bin', address.bin)
  return params.toString()
}

export function getScale(address: ScaleAddress): Promise<SizeGuide> {
  return request(`/api/scale?${scaleQuery(address)}`)
}

export function postScale(edit: ScaleEdit) {
  return request<{ snapshot: Snapshot; guide: SizeGuide }>('/api/scale', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(edit),
  })
}

export function postVehicle(code: string, status: VehicleStatus) {
  return request<{ snapshot: Snapshot }>(`/api/vehicles/${code}/status`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ status }),
  })
}
