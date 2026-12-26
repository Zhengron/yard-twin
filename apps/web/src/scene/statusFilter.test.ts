import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { BinGeom } from '@yard-twin/domain'
import { filterBins } from './statusFilter.ts'
test('status filters preserve source and separate picks from reservations', () => {
  const bins = ['empty','occupied','reserved','locked'].map((status,i) => ({status,code:String(i)} as BinGeom))
  const picks = new Set(['2'])
  assert.equal(filterBins(bins,'all',picks),bins)
  for (const status of ['empty','occupied','reserved','locked'] as const) assert.deepEqual(filterBins(bins,status,picks),bins.filter(b=>b.status===status))
  assert.deepEqual(filterBins(bins,'pick',picks),[bins[2]])
  assert.deepEqual(filterBins(bins,'pick',new Set()),[])
  assert.deepEqual(filterBins([],'occupied',picks),[])
  assert.equal(bins.length,4)
})
