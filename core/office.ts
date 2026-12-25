import { z } from 'zod'
import { byId, initialSales, maxParty, total, type Show } from './venue.ts'

export const holdMs = 120_000
export const raceMs = 30_000
const id = z.uuid()
const party = z
  .array(
    z
      .string()
      .max(3)
      .refine((s) => byId.has(s)),
  )
  .min(1)
  .max(maxParty)
  .refine((list) => list.length === new Set(list).size, 'Duplicate seat')
const context = z
  .object({ room: id, show: z.enum(['friday', 'matinee', 'saturday']), buyer: id })
  .strict()
const attempt = context.extend({ attempt: id })

export const command = z.discriminatedUnion('action', [
  context.extend({ action: z.literal('inspect') }),
  attempt.extend({
    action: z.literal('hold'),
    seats: party,
    simulation: z.literal(true).optional(),
  }),
  attempt.extend({ action: z.literal('release') }),
  attempt.extend({ action: z.literal('confirm') }),
])
export type Command = z.infer<typeof command>
export type Context = z.infer<typeof context>
export type Step = Command extends infer C
  ? C extends Context
    ? Omit<C, keyof Context>
    : never
  : never
type Reservation = {
  buyer: string
  attempt: string
  seats: string[]
  expires: number
  simulation: boolean
  state: 'held' | 'confirmed' | 'released' | 'expired'
  serial?: number
}
export type Ledger = { revision: number; entries: Reservation[] }
export const empty = (): Ledger => ({ revision: 0, entries: [] })
export const keyFor = ({ room, show }: Context) => room + '#' + show
export type Booking = Pick<Reservation, 'attempt' | 'seats' | 'expires' | 'serial'> & {
  total: number
}
export type Result =
  | 'ok'
  | 'occupied'
  | 'expired'
  | 'released'
  | 'confirmed'
  | 'unknown'
  | 'different'
  | 'active'
  | 'simulation'
export type Reply = {
  now: number
  revision: number
  sold: string[]
  held: string[]
  mine?: Booking
  result: Result
  replay: boolean
}
export type Transport = (request: Command) => Promise<Reply>

function active(r: Reservation) {
  return r.state === 'held' || r.state === 'confirmed'
}
function view(
  book: Ledger,
  show: Show,
  buyer: string,
  now: number,
  result: Result,
  replay = false,
): Reply {
  const sold = initialSales(show)
  const held: string[] = []
  let mine: Booking | undefined
  for (const r of book.entries.filter(active)) {
    if (r.buyer === buyer) {
      mine = {
        attempt: r.attempt,
        seats: r.seats,
        expires: r.expires,
        total: total(r.seats),
        serial: r.serial,
      }
    } else if (r.state === 'confirmed') sold.push(...r.seats)
    else held.push(...r.seats)
  }
  // Never return other buyers' attempt IDs or the whole ledger.
  return { now, revision: book.revision, sold, held, mine, result, replay }
}

// Both adapters call this inside one exclusive read/modify/write transaction.
// Take the clock sample after acquiring the lock, even for a waiting confirmation.
export function apply(book: Ledger, input: Command, now: number): Reply {
  const { show, buyer } = input
  const reply = (result: Result, replay = false) => view(book, show, buyer, now, result, replay)
  for (const r of book.entries) {
    if (r.state === 'held' && r.expires <= now) {
      r.state = 'expired'
      book.revision++
    }
  }
  if (input.action === 'inspect') return reply('ok')
  const record = book.entries.find((r) => r.attempt === input.attempt)
  if (record && record.buyer !== buyer) return reply('unknown')
  if (input.action === 'hold') {
    const seats = [...input.seats].sort()
    if (record) {
      if (
        [...record.seats].sort().join(',') !== seats.join(',') ||
        record.simulation !== !!input.simulation
      )
        return reply('different')
      return reply(record.state === 'held' ? 'ok' : record.state, true)
    }
    if (book.entries.some((r) => r.buyer === buyer && active(r))) return reply('active')
    const unavailable = new Set([
      ...initialSales(show),
      ...book.entries.filter(active).flatMap((r) => r.seats),
    ])
    if (seats.some((s) => unavailable.has(s))) return reply('occupied')
    book.entries.push({
      buyer,
      attempt: input.attempt,
      seats: [...input.seats],
      expires: now + (input.simulation ? raceMs : holdMs),
      state: 'held',
      simulation: !!input.simulation,
    })
  } else {
    if (!record) return reply('unknown')
    if (record.state === 'confirmed')
      return reply(input.action === 'confirm' ? 'ok' : 'confirmed', true)
    if (record.state === 'released')
      return reply(input.action === 'release' ? 'ok' : 'released', true)
    if (record.state === 'expired') return reply('expired')
    if (input.action === 'confirm') {
      if (record.simulation) return reply('simulation')
      record.state = 'confirmed'
      record.serial = book.revision + 1
    } else record.state = 'released'
  }
  book.revision++
  return reply('ok')
}
