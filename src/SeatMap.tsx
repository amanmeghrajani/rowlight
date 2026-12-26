import { useRef, useState, useLayoutEffect, type KeyboardEvent, type CSSProperties } from 'react'
import {
  Check,
  Expand,
  LockKeyhole,
  Minus,
  Plus,
  Sparkles,
  X,
  Keyboard,
  Rows3,
  Map,
  ChevronDown,
} from 'lucide-react'
import { rows, byId, prices, seats, type Seat } from '../core/venue.ts'
import type { Reply } from '../core/office.ts'

const WIDTH = 790,
  HEIGHT = 492
type Position = { left: string; top: string; transform?: string }
function place(s: Seat): Position {
  const x = s.offset * 35.6
  const y = 117 + s.row * 36 + (s.row >= 3 ? 11 : 0) + (s.row >= 7 ? 11 : 0) - 0.00038 * x * x
  return {
    left: 50 + (x / WIDTH) * 100 + '%',
    top: (100 * y) / HEIGHT + '%',
    transform: `translate(-50%,-50%) rotate(${-x * 0.04}deg)`,
  }
}

const zones = Object.entries(prices)
const arrow = (seat: Seat, event: KeyboardEvent) => {
  const row = rows[seat.row]
  switch (event.key) {
    case 'Home':
      return row[0]
    case 'End':
      return row.at(-1)
    case 'ArrowLeft':
      return row[seat.number - 2]
    case 'ArrowRight':
      return row[seat.number]
    case 'ArrowUp':
    case 'ArrowDown': {
      const nearby = rows[seat.row + (event.key === 'ArrowUp' ? -1 : 1)]
      return nearby?.reduce((a, b) =>
        Math.abs(a.offset - seat.offset) < Math.abs(b.offset - seat.offset) ? a : b,
      )
    }
  }
}
export function Glyph({ state = '' }: { state?: string }) {
  return (
    <span aria-hidden className={'cushion ' + state}>
      {state === 'picked' ? (
        <Check />
      ) : state === 'held' ? (
        <LockKeyhole />
      ) : state === 'sold' ? (
        <X />
      ) : null}
    </span>
  )
}
type Props = {
  data: Reply
  selected: string[]
  choose: (seat: Seat) => void
  disabled: boolean
  find: () => void
}

export function SeatMap({ data, selected, choose, disabled, find }: Props) {
  const [cursor, setCursor] = useState(selected[0] ?? 'E9')
  const [list, setList] = useState(false)
  const [row, setRow] = useState(byId.get(cursor)!.row)
  const [zoom, setZoom] = useState(0)
  const container = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<string>()
  const [focus, setFocus] = useState<string>()
  const state = (id: string) =>
    data.sold.includes(id)
      ? 'sold'
      : data.held.includes(id)
        ? 'held'
        : selected.includes(id)
          ? 'picked'
          : ''
  const blocked = (id: string) => disabled || data.held.includes(id) || data.sold.includes(id)
  const description = (s: Seat) =>
    `${s.id} · ${s.zone} · $${prices[s.zone]}${state(s.id) === 'sold' ? ' · Sold' : state(s.id) === 'held' ? ' · Held' : ''}`
  const pop = byId.get(hover ?? focus ?? '')
  const scale = [1, 1.45, 2.1][zoom]
  useLayoutEffect(() => {
    const view = container.current
    const target = view?.querySelector<HTMLButtonElement>('[tabindex="0"]')
    if (!view || !target) return
    view.scrollLeft = target.offsetLeft - view.clientWidth / 2
    view.scrollTop = target.offsetTop - view.clientHeight / 2
  }, [zoom, list])
  function move(event: KeyboardEvent<HTMLButtonElement>, seat: Seat) {
    if (!['Home', 'End', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key))
      return
    event.preventDefault()
    const next = arrow(seat, event)
    if (!next) return
    const element = container.current?.querySelector<HTMLButtonElement>(`[data-seat="${next.id}"]`)
    element?.focus({ preventScroll: true })
    element?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }
  return (
    <section className="map panel" aria-label="Main floor">
      <div className="mapHead">
        <div>
          <h1>
            {data.mine?.serial
              ? 'Your seating plan'
              : data.mine
                ? 'Review your seats'
                : 'Choose your seats'}
          </h1>
          <p>{data.mine ? 'Main floor · Marlowe Theatre' : 'Main floor · Select up to 6 seats'}</p>
        </div>
        {!data.mine && (
          <button className="find" onClick={find} disabled={disabled}>
            <Sparkles size={17} />
            Best available
          </button>
        )}
      </div>
      <div className="mapBody">
        <button
          className="byRow"
          onClick={() => {
            setList(!list)
            setRow(byId.get(cursor)!.row)
            setHover(undefined)
            setFocus(undefined)
          }}
        >
          {list ? (
            <>
              <Map size={16} />
              Seat map
            </>
          ) : (
            <>
              <Rows3 size={16} />
              By row
            </>
          )}
        </button>
        {list ? (
          <div className="rowPicker">
            <label className="rowSelect">
              <select
                aria-label="Choose a row"
                value={row}
                onChange={(e) => setRow(Number(e.target.value))}
              >
                {rows.map(([first], i) => (
                  <option key={i} value={i}>
                    Row {first.letter} · {first.zone} · ${prices[first.zone]}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
            <div className="blocks">
              {(['left', 'middle', 'right'] as const).map((block) => (
                <div key={block} aria-label={block + ' section'} role="group">
                  {rows[row]
                    .filter((s) => s.block === block)
                    .map((s) => (
                      <button
                        className={s.zone}
                        aria-label={description(s)}
                        key={s.id}
                        disabled={blocked(s.id)}
                        aria-pressed={state(s.id) === 'picked'}
                        onClick={() => {
                          setCursor(s.id)
                          choose(s)
                        }}
                      >
                        <Glyph state={state(s.id)} />
                        {s.id}
                      </button>
                    ))}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="zoom" aria-label="Map zoom" role="group">
              <button aria-label="Zoom out" disabled={!zoom} onClick={() => setZoom(zoom - 1)}>
                <Minus />
              </button>
              <button aria-label="Fit entire map" onClick={() => setZoom(0)}>
                <Expand />
              </button>
              <button aria-label="Zoom in" disabled={zoom === 2} onClick={() => setZoom(zoom + 1)}>
                <Plus />
              </button>
            </div>
            <div className="window" ref={container}>
              <div
                className="drawing"
                style={{ '--scale': scale } as CSSProperties}
                role="group"
                aria-label="Seats"
                aria-describedby="keys"
              >
                <svg className="stage" viewBox="0 0 790 90" aria-hidden="true">
                  <defs>
                    <linearGradient id="glow" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0" stopColor="#dbd6ff" />
                      <stop offset="1" stopColor="#f9f8ff" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path fill="url(#glow)" d="M143 32Q395 81 647 32L670 78Q395 116 120 78Z" />
                  <path
                    stroke="#6e58cd"
                    strokeWidth="3"
                    strokeLinecap="round"
                    fill="none"
                    d="M143 32Q395 81 647 32"
                  />
                  <text x="397" y="37" textAnchor="middle">
                    STAGE
                  </text>
                </svg>
                {rows.flatMap((r) =>
                  ['left', 'right'].map((side) => (
                    <span
                      className={'letter ' + side}
                      aria-hidden
                      key={r[0].letter + side}
                      style={{ top: place(r[0]).top }}
                    >
                      {r[0].letter}
                    </span>
                  )),
                )}
                {seats.map((s) => (
                  <button
                    key={s.id}
                    className={'seat ' + s.zone}
                    style={place(s)}
                    aria-label={description(s)}
                    tabIndex={cursor === s.id ? 0 : -1}
                    data-seat={s.id}
                    aria-disabled={blocked(s.id)}
                    aria-pressed={state(s.id) === 'picked'}
                    onKeyDown={(e) => move(e, s)}
                    onFocus={(e) => {
                      setCursor(s.id)
                      if (e.currentTarget.matches(':focus-visible')) setFocus(s.id)
                    }}
                    onBlur={() => setFocus(undefined)}
                    onPointerEnter={(e) => {
                      if (e.pointerType !== 'touch') setHover(s.id)
                    }}
                    onPointerLeave={() => setHover(undefined)}
                    onClick={() => {
                      setCursor(s.id)
                      if (!blocked(s.id)) choose(s)
                    }}
                  >
                    <Glyph state={state(s.id)} />
                  </button>
                ))}
                {pop && (
                  <span
                    className="tooltip"
                    aria-hidden
                    style={{
                      top: place(pop).top,
                      left: `clamp(110px, ${place(pop).left}, 100% - 110px)`,
                    }}
                  >
                    {description(pop)}
                  </span>
                )}
              </div>
            </div>
          </>
        )}
      </div>
      <div className="legend">
        <div>
          {zones.map(([zone, price]) => (
            <span className={zone} key={zone}>
              <Glyph />
              {zone} <b>${price}</b>
            </span>
          ))}
        </div>
        <div>
          <span>
            <Glyph state="picked" />
            Selected
          </span>
          <span>
            <Glyph state="sold" />
            Sold
          </span>
          {data.held.length > 0 && (
            <span>
              <Glyph state="held" />
              Held
            </span>
          )}
        </div>
      </div>
      <p id="keys">
        <Keyboard size={17} />{' '}
        {list ? (
          'Tab through open seats. Each group is separated by an aisle.'
        ) : (
          <>
            Use arrow keys to move, Space to select. <span>Zoom in for a closer view.</span>
          </>
        )}
      </p>
    </section>
  )
}
