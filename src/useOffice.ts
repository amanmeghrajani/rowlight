import { useEffect, useRef, useState } from 'react'
import type { Command, Context, Reply, Step } from '../core/office.ts'
import { request } from './transport.ts'

export type Race = { seats: string[]; outcome: Reply[] }
export function useOffice(context: Context) {
  const [snapshot, setSnapshot] = useState<Reply>()
  const [seconds, setSeconds] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<Command>()
  const [notice, setNotice] = useState('')
  const [race, setRace] = useState<Race>()
  const record = useRef<Reply | undefined>(undefined)
  const inFlight = useRef(false)
  const paused = useRef(false)
  const version = useRef(0)
  const deadline = useRef(0)

  function accept(reply: Reply) {
    const last = record.current
    if (last && last.revision > reply.revision) return
    if (last?.mine && !reply.mine && reply.now >= last.mine.expires)
      setNotice('Your hold expired. These seats are open to other buyers again.')
    record.current = reply
    deadline.current =
      reply.mine && !reply.mine.serial ? performance.now() + (reply.mine.expires - reply.now) : 0
    setSeconds(Math.max(0, Math.ceil((deadline.current - performance.now()) / 1000)))
    setSnapshot(reply)
    setError('')
  }

  useEffect(() => {
    let alive = true
    let reading = false
    async function inspect() {
      if (reading || inFlight.current || paused.current) return
      reading = true
      const stamp = version.current
      try {
        const next = await request({ ...context, action: 'inspect' })
        if (alive && stamp === version.current) accept(next)
      } catch {
        if (alive && stamp === version.current) setError('Seat updates paused. Reconnecting…')
      } finally {
        reading = false
      }
    }
    void inspect()
    const sync = window.setInterval(inspect, 1250)
    const timer = window.setInterval(() => {
      if (!deadline.current || paused.current) return
      const remaining = Math.max(0, Math.ceil((deadline.current - performance.now()) / 1000))
      setSeconds(remaining)
      if (!remaining) void inspect()
    }, 250)
    window.addEventListener('focus', inspect)
    return () => {
      alive = false
      clearInterval(sync)
      clearInterval(timer)
      window.removeEventListener('focus', inspect)
    }
  }, [context])

  async function run(action: () => Promise<void>) {
    if (inFlight.current) return
    version.current++
    inFlight.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch {
      setError('Could not verify the result. Check your connection and retry.')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  function perform(step: Step, dropReply = false) {
    const input: Command = { ...context, ...step }
    return run(async () => {
      // A failed write may already be committed. Keep input stable until reconciled.
      paused.current = true
      setPending(input)
      const next = await request(input)
      if (dropReply && next.result === 'ok') {
        setError('Confirmation reply lost. Retry with the same hold to retrieve your ticket.')
        return
      }
      paused.current = false
      setPending(undefined)
      accept(next)
      if (next.result === 'occupied')
        setNotice('Another buyer got there first. Your whole group is still unbooked.')
      else if (next.result === 'expired')
        setNotice('Your hold expired. Select available seats to try again.')
      else if (next.result !== 'ok')
        setNotice('This reservation has changed. Check the latest seats.')
      else if (next.replay && next.mine?.serial)
        setNotice('Original ticket recovered. No second booking.')
    })
  }
  function simulate(seats: string[]) {
    return run(async () => {
      const rival = () =>
        request({
          ...context,
          buyer: crypto.randomUUID(),
          action: 'hold',
          attempt: crypto.randomUUID(),
          simulation: true,
          seats,
        })
      const outcome = await Promise.all([rival(), rival()])
      const current = await request({ ...context, action: 'inspect' })
      accept(current)
      setRace({ seats, outcome })
    })
  }
  return {
    snapshot,
    seconds,
    busy,
    error,
    notice,
    setNotice,
    pending,
    perform,
    simulate,
    race,
    setRace,
  }
}
