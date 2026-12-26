import { createRoot } from 'react-dom/client'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, CircleHelp, FlaskConical, Info, Minus, Plus, X } from 'lucide-react'
import { TicketPanel } from './TicketPanel.tsx'
import { z } from 'zod'
import { prices, suggest, total, initialSales, type Show, type Zone } from '../core/venue.ts'
import { SeatMap, Glyph } from './SeatMap.tsx'
import { useOffice } from './useOffice.ts'
import { hosted } from './transport.ts'
import './style.css'

const locationUrl = new URL(location.href)
const room = z.uuid().safeParse(locationUrl.searchParams.get('room')).data ?? crypto.randomUUID()
const buyerKey = 'rowlight:buyer:' + room
function identify() {
  try {
    const id = z.uuid().safeParse(sessionStorage.getItem(buyerKey)).data ?? crypto.randomUUID()
    sessionStorage.setItem(buyerKey, id)
    return id
  } catch {
    return crypto.randomUUID()
  }
}
const buyer = identify()
function startShow() {
  const value = locationUrl.searchParams.get('show')
  return value === 'matinee' || value === 'saturday' ? value : 'friday'
}
const linked = (show: Show) => {
  const url = new URL(locationUrl)
  url.search = new URLSearchParams({ room, show }).toString()
  url.hash = ''
  return url.href
}
const money = (n: number) => '$' + n
const storage = hosted ? 'This browser · IndexedDB' : 'Local API · SQLite'

function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = ref.current!
    const trigger = document.activeElement
    node.showModal()
    // Close while mounted. Removing an open dialog first loses native focus restoration.
    return () => {
      node.close()
      if (trigger instanceof HTMLElement && trigger.isConnected)
        trigger.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby="title"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div className="popup">
        <div className="line">
          <h2 id="title">{title}</h2>
          <button className="icon" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function Header({
  step,
  help,
  race,
  canRace,
}: {
  step: number
  help: () => void
  race: () => void
  canRace: boolean
}) {
  return (
    <header>
      <div className="wrap header">
        <div className="brand">
          <img src="./logo.svg" alt="" width="36" height="36" />
          Rowlight
        </div>
        <ol aria-label="Booking progress">
          {['Seats', 'Review', 'Tickets'].map((name, i) => (
            <li
              key={name}
              aria-current={i === step ? 'step' : undefined}
              className={i <= step ? 'on' : ''}
            >
              <span>{i < step ? <Check size={14} /> : i + 1}</span>
              {name}
            </li>
          ))}
        </ol>
        <div className="actions">
          {canRace && (
            <button className="race" onClick={race}>
              <FlaskConical size={17} />
              Race demo
            </button>
          )}
          <button
            className="icon"
            aria-label="How the demo works"
            title="How the demo works"
            onClick={help}
          >
            <CircleHelp size={21} />
          </button>
        </div>
      </div>
    </header>
  )
}

function BestAvailable({
  size,
  blocked,
  pick,
}: {
  size: number
  blocked: string[]
  pick: (ids: string[]) => void
}) {
  const [n, number] = useState(size || 2)
  const [zone, area] = useState<Zone>()
  const ids = suggest(n, blocked, zone)
  return (
    <>
      <p>Find seats in the same row without crossing an aisle. We favor a central view.</p>
      <div className="line count">
        <b>Party size</b>
        <div>
          <button
            className="icon"
            disabled={n === 1}
            onClick={() => number(n - 1)}
            aria-label="Fewer seats"
          >
            <Minus />
          </button>
          <strong>{n}</strong>
          <button
            className="icon"
            disabled={n === 6}
            onClick={() => number(n + 1)}
            aria-label="More seats"
          >
            <Plus />
          </button>
        </div>
      </div>
      <fieldset>
        <legend>Price per seat</legend>
        {([undefined, 'Front', 'Center', 'Rear'] as const).map((z) => (
          <label key={z ?? 'any'} className={'choice ' + z}>
            <input type="radio" name="zone" checked={zone === z} onChange={() => area(z)} />
            {z && <Glyph />}
            {z ?? 'Any section'}
            <b>{z ? money(prices[z]) : '$44 – $96'}</b>
          </label>
        ))}
      </fieldset>
      <p className="example" role="status">
        {ids.length
          ? ids.join(', ') + ' · ' + money(total(ids)) + ' total'
          : 'No contiguous group here. Try a different price or party size.'}
      </p>
      <button className="primary" disabled={!ids.length} onClick={() => pick(ids)}>
        Select {n} {n === 1 ? 'seat' : 'seats'}
      </button>
    </>
  )
}

function InfoPanel({ show }: { show: Show }) {
  return (
    <>
      <p>
        Afterglow is a fictional dance performance. Start with the suggested pair or pick your own.
        There are no charges.
      </p>
      <h3>Two minutes to decide</h3>
      <p>
        Only a hold reserves seats. It covers your whole group. A lost checkout reply can be retried
        with the same booking ID.
      </p>
      <h3>Try another buyer</h3>
      <p>
        {hosted
          ? 'Tabs in this browser share a seat ledger. Other devices have their own copy.'
          : 'Tabs and browsers connected to this local API share a SQLite ledger.'}{' '}
        Open the same show as a new buyer and try to hold the same seats.
      </p>
      <a className="primary" target="_blank" rel="noopener" href={linked(show)}>
        Open another buyer tab
      </a>
      <p className="technical">{storage}</p>
    </>
  )
}

function Performance({ show, change }: { show: Show; change: (show: Show) => void }) {
  const context = useMemo(() => ({ room, buyer, show }), [show])
  const office = useOffice(context)
  const { snapshot: data, busy, setNotice, error, simulate, pending, race, setRace } = office
  const [choice, setChoice] = useState(() => suggest(2, initialSales(show)))
  const [modal, setModal] = useState<'info' | 'find' | 'race' | null>(null)
  const [raceSeats, setRaceSeats] = useState<string[]>([])
  const mine = data?.mine
  const lastHold = useRef('')
  useEffect(() => {
    if (mine && mine.attempt !== lastHold.current) {
      setChoice(mine.seats)
      lastHold.current = mine.attempt
    }
  }, [mine])
  const selected = mine?.seats ?? choice
  const blocked = data ? [...data.held, ...data.sold] : []
  const conflicts = selected.filter((s) => blocked.includes(s))
  const limit = busy || !!pending || !!error || !data
  const fixed = !!mine || limit
  const step = mine?.serial ? 2 : mine ? 1 : 0
  function pick(ids: string[]) {
    setNotice('')
    setChoice(ids)
    close()
  }
  function close() {
    if (busy) return
    setModal(null)
    setRace(undefined)
  }
  function toggle(id: string) {
    if (fixed) return
    if (choice.includes(id)) pick(choice.filter((x) => x !== id))
    else if (choice.length < 6) pick([...choice, id])
    else setNotice('Up to six seats per booking. Remove one to continue.')
  }
  function runDemo() {
    const ids = choice.length && !conflicts.length ? choice : suggest(choice.length || 2, blocked)
    setRaceSeats(ids)
    setModal('race')
  }
  const replacement = suggest(selected.length, blocked)
  return (
    <>
      <Header
        step={step}
        help={() => setModal('info')}
        race={runDemo}
        canRace={!fixed || modal === 'race'}
      />
      <main className="wrap">
        {!data ? (
          <div className="panel waiting" role="status">
            {error || 'Opening the box office…'}
            {error && (
              <p>
                Allow browser storage or run the local demo.{' '}
                <button className="link" onClick={() => location.reload()}>
                  Reload
                </button>
              </p>
            )}
          </div>
        ) : (
          <>
            <SeatMap
              data={data}
              selected={selected}
              disabled={fixed}
              choose={(s) => toggle(s.id)}
              find={() => setModal('find')}
            />
            <TicketPanel
              show={show}
              change={change}
              office={office}
              selected={selected}
              conflicts={conflicts}
              replacement={replacement}
              pick={pick}
              toggle={toggle}
              find={() => setModal('find')}
            />
          </>
        )}
      </main>
      <footer className="wrap">
        <button onClick={() => setModal('info')}>
          <Info size={15} />
          Demo · No real purchases
        </button>
        <a href="https://github.com/amanmeghrajani/rowlight" target="_blank" rel="noreferrer">
          View source
        </a>
      </footer>

      {modal === 'find' && (
        <Dialog title="Best available" close={close}>
          <BestAvailable size={choice.length} blocked={blocked} pick={pick} />
        </Dialog>
      )}
      {modal === 'info' && (
        <Dialog title="About this box office" close={close}>
          <InfoPanel show={show} />
        </Dialog>
      )}
      {modal === 'race' && (
        <Dialog title={race ? 'Race results' : 'One group, two buyers'} close={close}>
          {!race ? (
            <>
              <p>
                Two simulated buyers will request <b>{raceSeats.join(', ') || 'a group'}</b> at the
                same time. Only one can hold the group, for 30 seconds.
              </p>
              <p>See which buyer wins, then find a replacement for your own booking.</p>
              {error && <p className="message warning">{error}</p>}
              <button
                className="primary"
                disabled={busy || !raceSeats.length}
                onClick={() => {
                  setChoice(raceSeats)
                  void simulate(raceSeats)
                }}
              >
                {busy ? 'Requesting…' : 'Run seat race'}
              </button>
              <a className="secondary" href={linked(show)} target="_blank" rel="noopener">
                Open another buyer tab
              </a>
            </>
          ) : (
            <>
              <p role="status">
                <b>{race.outcome.filter((r) => r.result === 'ok').length} of 2 holds accepted</b>{' '}
                for {race.seats.join(', ')}.
              </p>
              <ul className="results">
                {race.outcome.map((r, i) => (
                  <li key={i} className="line">
                    <span>Buyer {i === 0 ? 'A' : 'B'}</span>
                    <b className={r.result === 'ok' ? 'win' : ''}>
                      {r.result === 'ok' ? 'Held together' : 'Conflict · 0 seats'}
                    </b>
                  </li>
                ))}
              </ul>
              <p>
                {conflicts.length
                  ? 'The losing buyer kept no seats. Try the nearest available group or let the hold expire.'
                  : 'The competing hold has expired. These seats are available again.'}
              </p>
              <button
                className="primary"
                onClick={() => (replacement.length ? pick(replacement) : setModal('find'))}
              >
                {replacement.length ? 'Select ' + replacement.join(', ') : 'Find another group'}
              </button>
              <button className="secondary" onClick={close}>
                Inspect seat map
              </button>
            </>
          )}
          <p className="technical">{storage}</p>
        </Dialog>
      )}
    </>
  )
}

function App() {
  const [show, change] = useState<Show>(startShow)
  useEffect(() => history.replaceState(null, '', linked(show)), [show])
  return <Performance key={show} show={show} change={change} />
}
createRoot(document.getElementById('root')!).render(<App />)
