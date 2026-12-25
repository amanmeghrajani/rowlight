import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { AddressInfo } from 'node:net'
import { createOfficeServer } from '../server/api.ts'
import { openOffice } from '../server/sqlite.ts'
import type { Reply } from '../core/office.ts'

const sample = () => ({
  room: crypto.randomUUID(),
  show: 'friday' as const,
  buyer: crypto.randomUUID(),
  action: 'hold' as const,
  attempt: crypto.randomUUID(),
  seats: ['E9', 'E10'],
})
test('HTTP validates input, responds with conflict details and commits only once', async (t) => {
  const app = createOfficeServer(':memory:')
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  t.after(() => app.close())
  const origin = 'http://127.0.0.1:' + (app.address() as AddressInfo).port
  const send = (data: unknown, extra = {}) =>
    fetch(origin + '/api/office', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...extra },
      body: JSON.stringify(data),
    })
  const a = sample()
  assert.equal((await send({ ...a, seats: [] })).status, 400)
  assert.equal((await send(a, { Origin: 'https://other.example' })).status, 403)
  assert.equal((await send('X'.repeat(5000))).status, 413)
  assert.equal((await fetch(origin + '/api/office')).status, 405)
  assert.equal((await fetch(origin + '/.local/box-office.sqlite')).status, 404)
  const writes = await Promise.all(
    Array.from({ length: 16 }, () => send({ ...sample(), room: a.room })),
  )
  assert.equal(writes.filter((r) => r.status === 200).length, 1)
  assert.equal(writes.filter((r) => r.status === 409).length, 15)
  for (const r of writes.filter((r) => r.status === 409)) {
    const data = (await r.json()) as Reply
    assert.equal(data.result, 'occupied')
    assert.deepEqual(data.held, a.seats)
  }
})
test(
  'separate SQLite writers serialize and a restart preserves the winning ticket',
  { timeout: 30000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'rowlight-'))
    const path = join(dir, 'test.sqlite')
    openOffice(path).close()
    const req = sample()
    const group = Array.from({ length: 6 }, () => ({ ...sample(), room: req.room }))
    const clients = group.map(() =>
      fork(new URL('./contender.ts', import.meta.url), [path], { execArgv: ['--import', 'tsx'] }),
    )
    t.after(() => {
      clients.forEach((c) => {
        if (c.exitCode === null) c.kill()
      })
      rmSync(dir, { recursive: true, force: true })
    })
    await Promise.all(clients.map((c) => once(c, 'message')))
    const pending = clients.map((c) => once(c, 'message'))
    clients.forEach((c, i) => c.send(group[i]))
    const replies = (await Promise.all(pending)).map((r) => r[0] as Reply)
    assert.equal(replies.filter((r) => r.result === 'occupied').length, 5)
    const { room, buyer, show, attempt } = group[replies.findIndex((r) => r.result === 'ok')]
    const db = openOffice(path)
    const confirm = { room, buyer, show, attempt, action: 'confirm' } as const
    const ticket = db.execute(confirm)
    db.close()
    const restarted = openOffice(path)
    const retry = restarted.execute(confirm)
    restarted.close()
    assert.equal(retry.replay, true)
    assert.deepEqual(retry.mine, ticket.mine)
  },
)
