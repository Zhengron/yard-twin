import type { SearchHit, Sku } from './types.ts'

const BIN_RE = /^P(\d{2})-WH(\d{2})-([A-Z])-(\d{2})-(\d{2})-(\d{2})-([12])$/
const RACK_RE = /^P(\d{2})-WH(\d{2})-([A-Z])-(\d{2})-(\d{2})$/
const WAREHOUSE_RE = /^P(\d{2})-WH(\d{2})$/

export interface BinParts {
  park: string
  warehouse: string
  zone: string
  aisle: string
  rack: string
  level: string
  depth: '1' | '2'
}

export type Classified =
  | { kind: 'bin'; code: string; parts: BinParts; warehouse: string }
  | { kind: 'rack'; code: string; warehouse: string; zone: string; aisle: string; rack: string }
  | { kind: 'warehouse'; code: string; warehouse: string }
  | { kind: 'invalid'; reason: string }

export function formatBin(parts: BinParts): string {
  return `${parts.park}-${parts.warehouse}-${parts.zone}-${parts.aisle}-${parts.rack}-${parts.level}-${parts.depth}`
}

export function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

export function normalizeQuery(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '')
}

function looksLikeCode(text: string): boolean {
  return text.startsWith('P') || text.includes('-WH') || text.includes('WH')
}

export function classifyCode(raw: string): Classified {
  const text = normalizeQuery(raw)
  if (!text) return { kind: 'invalid', reason: '请输入货位、货架、仓库或物料' }
  const bin = BIN_RE.exec(text)
  if (bin) {
    const parts: BinParts = {
      park: `P${bin[1]}`,
      warehouse: `WH${bin[2]}`,
      zone: bin[3]!,
      aisle: bin[4]!,
      rack: bin[5]!,
      level: bin[6]!,
      depth: bin[7] as '1' | '2',
    }
    return { kind: 'bin', code: formatBin(parts), parts, warehouse: parts.warehouse }
  }
  const rack = RACK_RE.exec(text)
  if (rack) {
    return {
      kind: 'rack',
      code: `P${rack[1]}-WH${rack[2]}-${rack[3]}-${rack[4]}-${rack[5]}`,
      warehouse: `WH${rack[2]}`,
      zone: rack[3]!,
      aisle: rack[4]!,
      rack: rack[5]!,
    }
  }
  const warehouse = WAREHOUSE_RE.exec(text)
  if (warehouse) {
    return { kind: 'warehouse', code: `P${warehouse[1]}-WH${warehouse[2]}`, warehouse: `WH${warehouse[2]}` }
  }
  if (/^P\d{2}-WH\d{2}-[A-Z]-\d{2}-\d{2}-\d{2}-[^12]$/.test(text) || /-[03-9]$/.test(text) && text.split('-').length === 7) {
    return { kind: 'invalid', reason: '深度只能是 1 或 2' }
  }
  const segments = text.split('-')
  if (segments.length === 7 && !/^[12]$/.test(segments[6] ?? '')) {
    return { kind: 'invalid', reason: '深度只能是 1 或 2' }
  }
  if (looksLikeCode(text)) {
    return { kind: 'invalid', reason: '编号须为仓库两段、货架五段或货位七段' }
  }
  return { kind: 'invalid', reason: '编号无法识别' }
}

export function searchCampus(
  raw: string,
  bins: { code: string; warehouse: string; skuId: string | null; qty: number; status: string }[],
  skus: Sku[],
): { hits: SearchHit[]; error: string | null } {
  const text = raw.trim()
  if (!text) return { hits: [], error: null }
  const folded = normalizeQuery(text)
  if (looksLikeCode(folded) || BIN_RE.test(folded) || RACK_RE.test(folded) || WAREHOUSE_RE.test(folded)) {
    const classified = classifyCode(text)
    if (classified.kind === 'invalid') return { hits: [], error: classified.reason }
    if (classified.kind === 'bin') {
      const bin = bins.find((item) => item.code === classified.code)
      if (!bin) return { hits: [], error: '货位不存在' }
      return {
        hits: [{ kind: 'bin', code: bin.code, label: bin.code, warehouse: bin.warehouse }],
        error: null,
      }
    }
    if (classified.kind === 'rack') {
      const found = bins.some((item) => item.code.startsWith(`${classified.code}-`))
      if (!found) return { hits: [], error: '货架不存在' }
      return {
        hits: [{ kind: 'rack', code: classified.code, label: classified.code, warehouse: classified.warehouse }],
        error: null,
      }
    }
    const found = bins.some((item) => item.warehouse === classified.warehouse && item.code.startsWith(`${classified.code}-`))
    if (!found) return { hits: [], error: '仓库不存在' }
    return {
      hits: [{ kind: 'warehouse', code: classified.code, label: classified.code, warehouse: classified.warehouse }],
      error: null,
    }
  }

  const needle = text.toLowerCase()
  const matchedSkus = skus.filter(
    (sku) => sku.id.toLowerCase().includes(needle) || sku.name.toLowerCase().includes(needle),
  )
  const hits: SearchHit[] = []
  for (const sku of matchedSkus) {
    for (const bin of bins) {
      if (bin.skuId !== sku.id || bin.qty <= 0) continue
      hits.push({
        kind: 'sku',
        code: bin.code,
        label: `${sku.id} ${sku.name} · ${bin.qty} 件 · ${bin.code}`,
        warehouse: bin.warehouse,
      })
      if (hits.length >= 30) return { hits, error: null }
    }
  }
  if (hits.length === 0) return { hits: [], error: '没有匹配的物料或货位' }
  return { hits, error: null }
}
