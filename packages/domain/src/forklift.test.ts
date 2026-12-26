import assert from 'node:assert/strict'
import test from 'node:test'
import { FORK_REACH, planForkliftJob, sampleForklift, yawForNosePlusZ, type ForkBin, type ForkJobInput, type ForkTruck } from './forklift.ts'

const warehouse = { code: 'WH01', x: 0, z: 0, w: 40, d: 30 }

function bin(code: string, deckY: number): ForkBin {
  return { code, warehouse: 'WH01', x: 12, z: 8, faceZ: 11, deckY }
}

const docked: ForkTruck = { code: 'V02', x: 6, z: 28, status: 'docked', warehouse: 'WH01' }
const away: ForkTruck = { code: 'V01', x: 4, z: 4, status: 'transit', warehouse: null }

function input(patch: Partial<ForkJobInput>): ForkJobInput {
  return {
    type: 'outbound',
    trucks: [away, docked],
    warehouse,
    bins: [bin('A', 0.4), bin('B', 3.2)],
    lines: [
      { binCode: 'A', role: 'pick', pickSequence: 1 },
      { binCode: 'B', role: 'pick', pickSequence: 2 },
    ],
    ...patch,
  }
}

test('车头朝局部 +Z，偏航后与位移同向', () => {
  const cases = [
    { dx: 0, dz: 1, x: 0, z: 1 },
    { dx: 0, dz: -1, x: 0, z: -1 },
    { dx: 1, dz: 0, x: 1, z: 0 },
    { dx: -1, dz: 0, x: -1, z: 0 },
  ]
  for (const item of cases) {
    const yaw = yawForNosePlusZ(item.dx, item.dz)
    assert.ok(Math.abs(Math.sin(yaw) - item.x) < 1e-9)
    assert.ok(Math.abs(Math.cos(yaw) - item.z) < 1e-9)
  }
})

test('没有靠台叉车时不规划路线', () => {
  const plan = planForkliftJob(input({ trucks: [away] }))
  assert.equal(plan.ok, false)
  if (!plan.ok) assert.match(plan.reason, /靠到该仓月台/)
})

test('出库按拣货顺序逐格取货，货叉不超过行程', () => {
  const plan = planForkliftJob(input({}))
  assert.equal(plan.ok, true)
  if (!plan.ok) return
  assert.equal(plan.vehicleCode, 'V02')
  const picks = plan.frames.filter((frame) => frame.motion === 'pick').map((frame) => frame.binCode)
  assert.deepEqual(picks, ['A', 'B'])
  assert.ok(plan.frames.every((frame) => frame.lift <= FORK_REACH))
  const high = plan.frames.find((frame) => frame.binCode === 'B' && frame.motion === 'lift')
  assert.equal(high?.lift, FORK_REACH)
  const low = plan.frames.find((frame) => frame.binCode === 'A' && frame.motion === 'lift')
  assert.equal(low?.lift, 0.4)
  const end = plan.frames[plan.frames.length - 1]
  assert.equal(end?.motion, 'return')
  assert.equal(end?.x, docked.x)
  assert.equal(end?.carry, false)
  assert.equal(end?.lift, 0)
  const mid = sampleForklift(plan.frames, plan.frames[1]!.t / 2)
  assert.equal(mid.motion, plan.frames[1]?.motion)
  assert.ok(mid.x !== plan.frames[0]?.x || mid.z !== plan.frames[0]?.z)
})

test('跨仓单据拒绝执行', () => {
  const plan = planForkliftJob(
    input({
      bins: [{ ...bin('A', 0.4), warehouse: 'WH02' }],
      lines: [{ binCode: 'A', role: 'pick', pickSequence: 1 }],
    }),
  )
  assert.equal(plan.ok, false)
  if (!plan.ok) assert.match(plan.reason, /跨了仓库/)
})

test('入库从月台带货，移库先取后置且中途不回月台', () => {
  const inbound = planForkliftJob(
    input({
      type: 'inbound',
      lines: [{ binCode: 'A', role: 'target', pickSequence: 1 }],
      bins: [bin('A', 0.6)],
    }),
  )
  assert.equal(inbound.ok, true)
  if (inbound.ok) {
    assert.equal(inbound.frames[0]?.carry, true)
    assert.ok(inbound.frames.some((frame) => frame.motion === 'place'))
  }
  const moved = planForkliftJob(
    input({
      type: 'move',
      lines: [
        { binCode: 'A', role: 'source', pickSequence: 1 },
        { binCode: 'B', role: 'target', pickSequence: 2 },
      ],
    }),
  )
  assert.equal(moved.ok, true)
  if (!moved.ok) return
  const pickAt = moved.frames.findIndex((frame) => frame.motion === 'pick')
  const placeAt = moved.frames.findIndex((frame) => frame.motion === 'place')
  const returnBetween = moved.frames.slice(pickAt, placeAt).some((frame) => frame.motion === 'return')
  assert.ok(pickAt >= 0 && placeAt > pickAt)
  assert.equal(returnBetween, false)
})
