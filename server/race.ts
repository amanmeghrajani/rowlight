import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import type { Command, Reply } from '../core/office.ts'
import { createOfficeServer } from './api.ts'

const server = createOfficeServer(':memory:')
server.listen(0, '127.0.0.1')
await once(server, 'listening')
async function send(command: Command) {
  const response = await fetch(
    'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/office',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(command),
    },
  )
  assert.ok(response.ok || response.status === 409)
  return (await response.json()) as Reply
}
try {
  const room = crypto.randomUUID()
  const show = 'friday'
  const buyers = Array.from({ length: 32 }, () => ({
    buyer: crypto.randomUUID(),
    attempt: crypto.randomUUID(),
  }))
  // Every party needs E9. The unsuccessful requests must leave their side seat free.
  const snapshots = await Promise.all(
    buyers.map((b, i) =>
      send({
        ...b,
        room,
        show,
        action: 'hold',
        seats: i % 2 ? ['E8', 'E9'] : ['E9', 'E10'],
      }),
    ),
  )
  const wins = snapshots.filter((r) => r.result === 'ok')
  const conflicts = snapshots.filter((r) => r.result === 'occupied')
  assert.equal(wins.length, 1)
  assert.equal(conflicts.length, 31)
  const winner = wins[0].mine!
  for (const r of conflicts) {
    assert.deepEqual(r.held, winner.seats)
    assert.equal(r.mine, undefined)
  }
  console.log(
    `${buyers.length} buyers · ${wins.length} hold · ${conflicts.length} conflicts · seats ${winner.seats.join(', ')}`,
  )
  const untouched = winner.seats.includes('E8') ? 'E10' : 'E8'
  const probe = await send({
    room,
    show,
    buyer: crypto.randomUUID(),
    action: 'hold',
    attempt: crypto.randomUUID(),
    seats: [untouched],
  })
  assert.equal(probe.result, 'ok')
  console.log(`No partial hold · a new buyer acquired ${untouched}`)
  const owner = buyers.find((b) => b.attempt === winner.attempt)!
  const confirmations = await Promise.all(
    Array.from({ length: 8 }, () => send({ room, show, ...owner, action: 'confirm' })),
  )
  const serials = new Set(confirmations.map((r) => r.mine?.serial))
  const replays = confirmations.filter((r) => r.result === 'ok' && r.replay).length
  assert.ok(!serials.has(undefined))
  assert.equal(serials.size, 1)
  assert.equal(replays, 7)
  console.log(
    `${confirmations.length} confirmations · ${serials.size} receipt · ${replays} replays`,
  )
} finally {
  server.close()
}
