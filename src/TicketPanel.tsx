import { useEffect, useRef, useState } from 'react'
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  Clock3,
  LockKeyhole,
  MapPin,
  Printer,
  RotateCcw,
  Ticket,
  X,
} from 'lucide-react'
import { byId, prices, total, performances, type Show } from '../core/venue.ts'
import { Glyph } from './SeatMap.tsx'
import type { useOffice } from './useOffice.ts'

const money = (n: number) => '$' + n
const time = (n: number) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')

type Props = {
  show: Show
  change: (show: Show) => void
  office: ReturnType<typeof useOffice>
  selected: string[]
  conflicts: string[]
  replacement: string[]
  pick: (ids: string[]) => void
  toggle: (id: string) => void
  find: () => void
}

export function TicketPanel({
  show,
  change,
  office,
  selected,
  conflicts,
  replacement,
  pick,
  toggle,
  find,
}: Props) {
  const { snapshot: data, busy, seconds, notice, error, perform, pending } = office
  const mine = data?.mine
  const ticket = useRef<HTMLElement>(null)
  const [lose, setLose] = useState(false)
  const limit = busy || !!pending || !!error || !data
  const fixed = !!mine || limit
  const step = mine?.serial ? 2 : mine ? 1 : 0
  const retry = !!pending && !busy
  const title = step === 2 ? 'Tickets confirmed' : step === 1 ? 'Your hold' : 'Your seats'
  const summary = useRef<HTMLHeadingElement>(null)
  const pastStep = useRef(step)
  useEffect(() => {
    if (pastStep.current === step) return
    pastStep.current = step
    if (step === 1 || step === 2) {
      summary.current?.focus({ preventScroll: true })
      ticket.current?.scrollIntoView({ block: 'nearest' })
    } else setLose(false)
  }, [step])
  function retryAction() {
    if (!pending) return
    if (pending.action === 'hold')
      void perform({ action: 'hold', seats: pending.seats, attempt: pending.attempt })
    else if (pending.action === 'confirm' || pending.action === 'release')
      void perform({ action: pending.action, attempt: pending.attempt })
  }
  return (
    <aside ref={ticket} className="ticket panel" aria-label="Booking summary">
      <img
        className="art"
        src="./afterglow.webp"
        alt="A dancer silhouetted against the setting sun"
        width="2001"
        height="786"
      />
      <div className="show">
        <h2>Afterglow</h2>
        <p>
          <MapPin size={17} />
          Marlowe Theatre, Chicago
        </p>
        <label className="date">
          <CalendarDays size={17} />
          {!fixed ? (
            <>
              <select
                value={show}
                onChange={(e) => change(e.target.value as Show)}
                aria-label="Performance"
              >
                {Object.entries(performances).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </>
          ) : (
            performances[show]
          )}
        </label>
      </div>
      <div className="tear" />
      <div className="summary">
        <div className="line section">
          <h3 tabIndex={-1} ref={summary}>
            {title}
            {!mine && <span className="badge">{selected.length}</span>}
          </h3>
          {mine?.serial ? (
            <CheckCircle2 className="confirmed" />
          ) : mine ? (
            !retry && (
              <span className={'clock ' + (seconds <= 20 ? 'urgent' : '')} role="timer">
                <Clock3 size={16} />
                {time(seconds)}
              </span>
            )
          ) : (
            !fixed &&
            selected.length > 0 && (
              <button className="link" onClick={() => pick([])}>
                Clear
              </button>
            )
          )}
        </div>
        {mine?.serial && (
          <div className="receipt">DEMO · RL-{mine.attempt.slice(0, 8).toUpperCase()}</div>
        )}
        {selected.length === 0 && (
          <p className="empty">Pick seats on the map or use Best available to find a group.</p>
        )}
        <ul className="items">
          {selected.map((id) => {
            const s = byId.get(id)!
            const lost = conflicts.includes(id)
            return (
              <li key={id} className={s.zone + (lost ? ' lost' : '')}>
                <Glyph state={lost ? 'held' : ''} />
                <b>{id}</b>
                <span>{lost ? 'Unavailable' : s.zone}</span>
                <strong>{lost ? '—' : money(prices[s.zone])}</strong>
                {!mine && (
                  <button aria-label={'Remove ' + id} disabled={fixed} onClick={() => toggle(id)}>
                    <X size={16} />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
        <div aria-live="polite" className="visuallyHidden">
          {conflicts.length
            ? 'Selection unavailable'
            : selected.length + ' seats selected, ' + money(total(selected)) + ' total'}
        </div>
        <div role="status">
          {(error || notice) && (
            <p className={error ? 'message warning' : 'message'}>{error || notice}</p>
          )}
          {!mine && conflicts.length > 0 && (
            <p className="message warning">
              Another buyer has {conflicts.join(', ')}. Choose a new group.
            </p>
          )}
        </div>
        <div className="total line">
          <b>
            Total <small>USD</small>
          </b>
          <strong>{conflicts.length ? '—' : money(mine?.total ?? total(selected))}</strong>
        </div>
        {retry ? (
          <button className="primary" onClick={retryAction}>
            <RotateCcw size={18} />
            Retry {pending.action === 'confirm' ? 'confirmation' : pending.action}
          </button>
        ) : mine?.serial ? (
          <>
            <button className="primary" onClick={() => window.print()}>
              <Printer size={18} />
              Print tickets
            </button>
            <a href={location.pathname} className="secondary">
              Start a fresh demo
            </a>
          </>
        ) : mine ? (
          <>
            <label className="fault">
              <input
                type="checkbox"
                checked={lose}
                disabled={limit}
                onChange={(e) => setLose(e.target.checked)}
              />
              Simulate lost reply
            </label>
            <button
              className="primary"
              disabled={limit || !seconds}
              onClick={() => perform({ action: 'confirm', attempt: mine.attempt }, lose)}
            >
              <Ticket size={19} />
              Confirm tickets
            </button>
            <button
              className="secondary"
              disabled={limit}
              onClick={() => perform({ action: 'release', attempt: mine.attempt })}
            >
              Release seats
            </button>
          </>
        ) : conflicts.length ? (
          <button
            className="primary"
            disabled={fixed}
            onClick={() => (replacement.length ? pick(replacement) : find())}
          >
            {replacement.length ? 'Select ' + replacement.join(', ') : 'Find another group'}
          </button>
        ) : (
          <>
            <button
              className="primary"
              disabled={fixed || selected.length === 0}
              onClick={() =>
                perform({ action: 'hold', seats: selected, attempt: crypto.randomUUID() })
              }
            >
              <LockKeyhole size={18} />
              Hold {selected.length || ''} {selected.length === 1 ? 'seat' : 'seats'}
            </button>
            <p className="fine">
              <Clock3 size={15} />
              Seats held for 2 minutes
            </p>
          </>
        )}
      </div>
    </aside>
  )
}
