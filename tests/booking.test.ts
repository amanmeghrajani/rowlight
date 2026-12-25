import assert from 'node:assert/strict'
import { test } from 'node:test'
import { IDBFactory } from 'fake-indexeddb'
import {
  apply,
  command,
  empty,
  holdMs,
  raceMs,
  type Command,
  type Transport,
} from '../core/office.ts'
import {
  byId,
  initialSales,
  performances,
  seats,
  suggest,
  total,
  type Show,
} from '../core/venue.ts'
import { openOffice } from '../server/sqlite.ts'
import { browserOffice } from '../src/storage.ts'

export function party() {
  return {
    room: crypto.randomUUID(),
    buyer: crypto.randomUUID(),
    show: 'friday' as const,
    action: 'hold' as const,
    attempt: crypto.randomUUID(),
    seats: ['E9', 'E10'],
  }
}
test('strict request schemas reject invalid inventory, extra fields and client pricing', () => {
  const valid = party()
  assert.ok(command.safeParse(valid).success)
  for (const bad of [
    { room: 'other' },
    { buyer: '' },
    { show: 'sunday' },
    { price: 0 },
    { expires: 1 },
    { seats: ['E9', 'E9'] },
    { seats: ['Z1'] },
    { seats: ['E9', 4] },
    { seats: [] },
    { seats: ['E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7'] },
  ]) {
    assert.equal(command.safeParse({ ...valid, ...bad }).success, false)
  }
})
test('every seed fits the seating chart and recommendations respect aisles and tiers', () => {
  assert.equal(byId.size, 168)
  for (const show of Object.keys(performances) as Show[]) {
    const sold = initialSales(show)
    assert.equal(sold.length, new Set(sold).size)
    assert.ok(sold.every((s) => byId.has(s)))
    for (const size of [1, 2, 3, 4, 5, 6]) {
      const options = suggest(size, sold)
      if (options.length === 0) continue
      assert.equal(options.length, size)
      const start = byId.get(options[0])!
      options.forEach((id, i) => {
        const s = byId.get(id)!
        assert.equal(s.row, start.row)
        assert.equal(s.block, start.block)
        assert.equal(s.number, start.number + i)
        assert.ok(!sold.includes(id))
      })
    }
  }
  assert.deepEqual(suggest(2, initialSales('friday')), ['E9', 'E10'])
  assert.deepEqual(
    suggest(
      2,
      seats.filter((s) => !['E5', 'E6'].includes(s.id)).map((s) => s.id),
    ),
    [],
  )
  assert.deepEqual(suggest(5, initialSales('friday'), 'Front'), [])
  assert.equal(total(['A3', 'D7', 'J1']), 212)
})

for (const kind of ['SQLite', 'IndexedDB']) {
  function fixture() {
    let now = 5_000
    const clock = () => now
    const db = kind === 'SQLite' ? openOffice(':memory:', clock) : null
    const factory = new IDBFactory()
    const connect = (): Transport =>
      db ? async (req) => db.execute(req) : browserOffice(factory, clock)
    return {
      send: connect(),
      connect,
      wait: (n: number) => {
        now += n
      },
      close: () => db?.close(),
    }
  }
  test(
    kind + ' grants one entire group across 24 buyers with independent connections',
    async (t) => {
      const { connect, close } = fixture()
      t.after(close)
      const first = party()
      const results = await Promise.all(
        Array.from({ length: 24 }, (_, i) =>
          connect()({ ...party(), room: first.room, seats: ['E9', i % 2 ? 'E8' : 'E10'] }),
        ),
      )
      assert.equal(results.filter((r) => r.result === 'ok').length, 1)
      const losers = results.filter((r) => r.result === 'occupied')
      assert.equal(losers.length, 23)
      assert.ok(losers.every((r) => !r.mine && r.held.length === 2 && r.revision === 1))
      assert.ok(!JSON.stringify(losers).includes(results.find((r) => r.mine)!.mine!.attempt))
    },
  )
  test(kind + ' deduplicates a retry without extending the lease or changing seats', async (t) => {
    const { send, close, wait } = fixture()
    t.after(close)
    const req = party()
    const a = await send(req)
    assert.equal(a.mine?.total, 144)
    wait(10_000)
    const b = await send({ ...req, seats: ['E10', 'E9'] })
    assert.equal(b.replay, true)
    assert.deepEqual(b.mine, a.mine)
    assert.equal((await send({ ...req, seats: ['E8'] })).result, 'different')
    assert.equal((await send({ ...req, attempt: crypto.randomUUID() })).result, 'active')
    assert.equal((await send({ ...req, buyer: crypto.randomUUID() })).result, 'unknown')
  })
  test(
    kind + ' expiry is inclusive and stale confirms cannot steal the next owner’s seats',
    async (t) => {
      const { send, close, wait } = fixture()
      t.after(close)
      const hold = party()
      const { room, buyer, show, attempt } = hold
      await send(hold)
      wait(holdMs - 1)
      const rival = { ...party(), room }
      assert.equal((await send(rival)).result, 'occupied')
      wait(1)
      assert.equal((await send(rival)).result, 'ok')
      const reply = await send({ room, buyer, attempt, show, action: 'confirm' })
      assert.equal(reply.result, 'expired')
      assert.deepEqual(reply.held, hold.seats)
      assert.equal((await send(hold)).result, 'expired')
    },
  )
  test(kind + ' confirmation survives lost replies and cannot be undone by release', async (t) => {
    const { send, close, wait } = fixture()
    t.after(close)
    const hold = party()
    const { room, buyer, show, attempt } = hold
    await send(hold)
    const confirm = { room, buyer, attempt, show, action: 'confirm' } as const
    assert.equal((await send({ ...confirm, buyer: crypto.randomUUID() })).result, 'unknown')
    const a = await send(confirm)
    wait(holdMs * 2)
    const again = await send(confirm)
    assert.equal(again.replay, true)
    assert.equal(again.revision, a.revision)
    assert.deepEqual(again.mine, a.mine)
    assert.ok(again.mine?.serial)
    assert.equal((await send({ ...confirm, action: 'release' })).result, 'confirmed')
    const other = await send({ ...party(), room })
    assert.equal(other.result, 'occupied')
    assert.ok(other.sold.includes('E9') && other.sold.includes('E10'))
  })
  test(kind + ' late releases, different shows and rooms are isolated', async (t) => {
    const { send, close } = fixture()
    t.after(close)
    const request = party()
    const { room, buyer, show, attempt } = request
    await send(request)
    const release = { room, buyer, show, attempt, action: 'release' } as const
    assert.equal((await send({ ...request, room: crypto.randomUUID() })).result, 'ok')
    assert.equal((await send({ ...request, show: 'matinee', seats: ['E7'] })).result, 'ok')
    assert.equal((await send({ ...release, buyer: crypto.randomUUID() })).result, 'unknown')
    assert.equal((await send(release)).result, 'ok')
    const replacement = { ...request, attempt: crypto.randomUUID() }
    await send(replacement)
    assert.equal((await send(release)).mine?.attempt, replacement.attempt)
    assert.equal((await send(request)).result, 'released')
  })
  test(kind + ' simulator holds lapse after 30 seconds and cannot issue tickets', async (t) => {
    const { send, close, wait } = fixture()
    t.after(close)
    const request = party()
    const { room, buyer, show, attempt } = request
    const a = await send({ ...request, simulation: true })
    assert.equal(a.mine!.expires - a.now, raceMs)
    assert.equal(
      (await send({ room, buyer, show, attempt, action: 'confirm' })).result,
      'simulation',
    )
    wait(raceMs)
    assert.equal((await send({ ...party(), room })).result, 'ok')
  })
}

test('mixed traffic preserves exclusive ownership and never issues two tickets for a seat', () => {
  const book = empty()
  const base = party()
  let seed = 4721
  const next = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed * n) / 4294967296)
  }
  const buyers = Array.from({ length: 32 }, () => ({ ...party(), room: base.room }))
  for (let i = 0; i < 1200; i++) {
    const person = buyers[next(buyers.length)]
    const { room, buyer, show, attempt } = person
    const action = next(4)
    if (action === 0) person.attempt = crypto.randomUUID()
    const request: Command =
      action < 2
        ? { ...person, seats: ['E' + (7 + next(5)), 'F' + (10 + next(4))] }
        : { room, buyer, show, attempt, action: action === 2 ? 'confirm' : 'release' }
    const before = book.revision
    apply(book, request, i * 1400)
    assert.ok(book.revision >= before)
    const live = book.entries.filter((r) => ['held', 'confirmed'].includes(r.state))
    const claimed = live.flatMap((r) => r.seats)
    assert.equal(new Set(claimed).size, claimed.length)
    assert.equal(new Set(live.map((r) => r.buyer)).size, live.length)
  }
})
