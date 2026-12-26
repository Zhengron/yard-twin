export const FORK_REACH = 1.51

/** 模型车头是局部 +Z。`rotation.y = yawForNosePlusZ(dx, dz)` 后，车头世界方向是 `(sin yaw, cos yaw)`，与位移同向。 */
export function yawForNosePlusZ(dx: number, dz: number): number {
  return Math.atan2(dx, dz)
}

export type ForkMotion = 'idle' | 'travel' | 'lift' | 'pick' | 'place' | 'return'

export const FORK_MOTION_LABEL: Record<ForkMotion, string> = {
  idle: '待命',
  travel: '驶向货位',
  lift: '抬叉',
  pick: '取货',
  place: '置货',
  return: '返回月台',
}

export interface ForkFrame {
  t: number
  motion: ForkMotion
  x: number
  z: number
  lift: number
  carry: boolean
  binCode: string | null
  cartonX: number
  cartonY: number
  cartonZ: number
  hide: string[]
}

export interface ForkBin {
  code: string
  warehouse: string
  x: number
  z: number
  faceZ: number
  deckY: number
}

export interface ForkTruck {
  code: string
  x: number
  z: number
  status: 'transit' | 'docked' | 'left'
  warehouse: string | null
}

export interface ForkJobInput {
  type: 'inbound' | 'outbound' | 'move'
  trucks: ForkTruck[]
  warehouse: { code: string; x: number; z: number; w: number; d: number }
  bins: ForkBin[]
  lines: { binCode: string; role: 'source' | 'target' | 'pick'; pickSequence: number }[]
}

export type ForkPlan =
  | { ok: true; vehicleCode: string; frames: ForkFrame[]; duration: number }
  | { ok: false; reason: string }

const SPEED = 7

interface Cursor {
  t: number
  x: number
  z: number
  lift: number
  carry: boolean
  hide: string[]
}

function liftFor(deckY: number) {
  return Math.min(FORK_REACH, Math.max(0, deckY))
}

function push(
  frames: ForkFrame[],
  cursor: Cursor,
  next: {
    motion: ForkMotion
    x: number
    z: number
    lift: number
    carry: boolean
    binCode: string | null
    cartonX: number
    cartonY: number
    cartonZ: number
    seconds?: number
  },
) {
  const distance = Math.hypot(next.x - cursor.x, next.z - cursor.z)
  const liftDelta = Math.abs(next.lift - cursor.lift)
  const seconds = next.seconds ?? Math.max(0.45, distance / SPEED, liftDelta / 0.9)
  cursor.t += seconds
  cursor.x = next.x
  cursor.z = next.z
  cursor.lift = next.lift
  cursor.carry = next.carry
  frames.push({
    t: cursor.t,
    motion: next.motion,
    x: next.x,
    z: next.z,
    lift: next.lift,
    carry: next.carry,
    binCode: next.binCode,
    cartonX: next.cartonX,
    cartonY: next.cartonY,
    cartonZ: next.cartonZ,
    hide: [...cursor.hide],
  })
}

function tasksFor(input: ForkJobInput, byCode: Map<string, ForkBin>) {
  const ordered =
    input.type === 'outbound'
      ? input.lines.filter((line) => line.role === 'pick').sort((a, b) => a.pickSequence - b.pickSequence)
      : input.type === 'inbound'
        ? input.lines.filter((line) => line.role === 'target')
        : [
            ...input.lines.filter((line) => line.role === 'source'),
            ...input.lines.filter((line) => line.role === 'target'),
          ]
  const tasks: { bin: ForkBin; action: 'pick' | 'place' }[] = []
  for (const line of ordered) {
    const bin = byCode.get(line.binCode)
    if (!bin) return { ok: false as const, reason: '单据上的货位不在场景里' }
    if (bin.warehouse !== input.warehouse.code) return { ok: false as const, reason: '这张单据跨了仓库，叉车一次只进一座仓' }
    const action =
      input.type === 'inbound' || line.role === 'target' ? ('place' as const) : ('pick' as const)
    tasks.push({ bin, action })
  }
  if (tasks.length === 0) return { ok: false as const, reason: '这张单据没有可执行的货位' }
  return { ok: true as const, tasks }
}

export function planForkliftJob(input: ForkJobInput): ForkPlan {
  const truck = input.trucks
    .filter((item) => item.status === 'docked' && item.warehouse === input.warehouse.code)
    .sort((a, b) => a.code.localeCompare(b.code))[0]
  if (!truck) return { ok: false, reason: '请先把叉车靠到该仓月台' }
  const byCode = new Map(input.bins.map((bin) => [bin.code, bin]))
  const listed = tasksFor(input, byCode)
  if (!listed.ok) return listed
  const corridorZ = input.warehouse.z + input.warehouse.d - 2.6
  const frames: ForkFrame[] = []
  const cursor: Cursor = { t: 0, x: truck.x, z: truck.z, lift: 0, carry: input.type === 'inbound', hide: [] }
  frames.push({
    t: 0,
    motion: 'idle',
    x: truck.x,
    z: truck.z,
    lift: 0,
    carry: cursor.carry,
    binCode: null,
    cartonX: truck.x,
    cartonY: 0.55,
    cartonZ: truck.z,
    hide: [],
  })
  listed.tasks.forEach((task, index) => {
    const next = listed.tasks[index + 1]
    const bin = task.bin
    const forkY = liftFor(bin.deckY)
    const onForkY = forkY + 0.08
    push(frames, cursor, {
      motion: 'travel',
      x: bin.x,
      z: corridorZ,
      lift: cursor.carry ? Math.min(cursor.lift, 0.2) : 0,
      carry: cursor.carry,
      binCode: bin.code,
      cartonX: bin.x,
      cartonY: cursor.carry ? onForkY : bin.deckY,
      cartonZ: corridorZ,
    })
    push(frames, cursor, {
      motion: 'travel',
      x: bin.x,
      z: bin.faceZ,
      lift: 0.05,
      carry: cursor.carry,
      binCode: bin.code,
      cartonX: bin.x,
      cartonY: cursor.carry ? 0.2 : bin.deckY,
      cartonZ: bin.faceZ,
    })
    push(frames, cursor, {
      motion: 'lift',
      x: bin.x,
      z: bin.faceZ,
      lift: forkY,
      carry: cursor.carry,
      binCode: bin.code,
      cartonX: bin.x,
      cartonY: cursor.carry ? onForkY : bin.deckY,
      cartonZ: bin.faceZ,
    })
    if (task.action === 'pick') {
      cursor.hide.push(bin.code)
      push(frames, cursor, {
        motion: 'pick',
        x: bin.x,
        z: bin.faceZ,
        lift: forkY,
        carry: true,
        binCode: bin.code,
        cartonX: bin.x,
        cartonY: onForkY,
        cartonZ: bin.faceZ,
        seconds: 0.7,
      })
    } else {
      push(frames, cursor, {
        motion: 'place',
        x: bin.x,
        z: bin.faceZ,
        lift: forkY,
        carry: false,
        binCode: bin.code,
        cartonX: bin.x,
        cartonY: bin.deckY,
        cartonZ: bin.z,
        seconds: 0.7,
      })
    }
    const followUp = next && task.action === 'pick' && next.action === 'place'
    if (!followUp) {
      push(frames, cursor, {
        motion: 'return',
        x: bin.x,
        z: corridorZ,
        lift: 0.05,
        carry: cursor.carry,
        binCode: bin.code,
        cartonX: bin.x,
        cartonY: cursor.carry ? 0.2 : bin.deckY,
        cartonZ: corridorZ,
      })
      push(frames, cursor, {
        motion: 'return',
        x: truck.x,
        z: truck.z,
        lift: 0,
        carry: false,
        binCode: null,
        cartonX: truck.x,
        cartonY: 0.4,
        cartonZ: truck.z,
      })
    }
  })
  return { ok: true, vehicleCode: truck.code, frames, duration: cursor.t }
}

export function sampleForklift(frames: ForkFrame[], time: number): ForkFrame {
  const first = frames[0]
  if (!first) {
    return {
      t: 0,
      motion: 'idle',
      x: 0,
      z: 0,
      lift: 0,
      carry: false,
      binCode: null,
      cartonX: 0,
      cartonY: 0,
      cartonZ: 0,
      hide: [],
    }
  }
  if (time <= first.t) return first
  const last = frames[frames.length - 1] ?? first
  if (time >= last.t) return last
  let index = 1
  while (index < frames.length && (frames[index]?.t ?? 0) < time) index += 1
  const before = frames[index - 1] ?? first
  const after = frames[index] ?? last
  const span = after.t - before.t || 1
  const blend = (time - before.t) / span
  return {
    t: time,
    motion: after.motion,
    x: before.x + (after.x - before.x) * blend,
    z: before.z + (after.z - before.z) * blend,
    lift: before.lift + (after.lift - before.lift) * blend,
    carry: before.carry,
    binCode: after.binCode,
    cartonX: before.cartonX + (after.cartonX - before.cartonX) * blend,
    cartonY: before.cartonY + (after.cartonY - before.cartonY) * blend,
    cartonZ: before.cartonZ + (after.cartonZ - before.cartonZ) * blend,
    hide: after.motion === 'pick' || after.motion === 'place' ? after.hide : before.hide,
  }
}
