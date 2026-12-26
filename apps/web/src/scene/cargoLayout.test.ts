import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { BinGeom, RackGeom } from '@yard-twin/domain'
import { BOX_SIZES, packCargo, continuousDecks } from './cargoLayout.ts'
const bin = {code:'P01-WH01-A-01-01-01-1',warehouse:'WH01',zone:'A',aisle:'01',level:1,x:2,y:1,z:2,sx:2.1,sy:0.96,sz:0.86,qty:80,skuId:'FG-LABEL'} as BinGeom
const rack = {code:'P01-WH01-A-01-01',x:2,z:2,sx:2.45,sz:2.1} as RackGeom
test('packing respects all bounds for every size and unknown SKU', () => {
  for (const skuId of [...Object.keys(BOX_SIZES), 'unknown', null]) {
    const boxes=packCargo([{...bin,skuId}])
    assert.ok(boxes.length > 0 && boxes.length <= bin.qty)
    for(const b of boxes) {
      assert.ok(Math.abs(b.x-bin.x)+b.sx/2 <= bin.sx/2)
      assert.ok(Math.abs(b.z-bin.z)+b.sz/2 <= bin.sz/2)
      assert.ok(b.y+b.sy <= bin.y+bin.sy/2)
    }
  }
  assert.ok(packCargo([bin]).length > packCargo([{...bin,skuId:'FG-MOTOR'}]).length)
})
test('empty, hidden, tiny and low quantity do not overfill', () => {
  assert.deepEqual(packCargo([]),[])
  assert.deepEqual(packCargo([{...bin,qty:0}]),[])
  assert.deepEqual(packCargo([bin],[bin.code]),[])
  assert.deepEqual(packCargo([{...bin,sx:0.1}]),[])
  assert.equal(packCargo([{...bin,qty:1}]).length,1)
  assert.equal(packCargo([{...bin,qty:NaN}]).length,0)
})
test('decks bridge rack gaps and both depth slots, separating levels and aisles', () => {
  const next={...rack,code:'P01-WH01-A-01-02',x:4.85}
  const bins=[bin,{...bin,code:'P01-WH01-A-01-01-01-2'}, {...bin,code:'P01-WH01-A-01-02-01-1'}]
  const decks=continuousDecks([rack,next],bins)
  assert.equal(decks.length,1)
  assert.ok(Math.abs(decks[0]!.sx-5.3)<1e-8)
  assert.equal(continuousDecks([rack], [{...bin,level:2},bin,{...bin,aisle:'02'}]).length,3)
  assert.deepEqual(continuousDecks([],bins),[])
})
