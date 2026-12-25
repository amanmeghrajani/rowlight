export const performances = {
  friday: 'Fri, Mar 12, 2027 · 7:30 PM',
  matinee: 'Sat, Mar 13, 2027 · 2:00 PM',
  saturday: 'Sat, Mar 13, 2027 · 7:30 PM',
} as const
export type Show = keyof typeof performances
export const prices = { Front: 96, Center: 72, Rear: 44 } as const
export type Zone = keyof typeof prices
export const maxParty = 6
export type Seat = {
  id: string
  row: number
  letter: string
  number: number
  zone: Zone
  block: 'left' | 'middle' | 'right'
  offset: number
}

// Number seats straight through the aisles, but never recommend a group across one.
export const rows: Seat[][] = Array.from('ABCDEFGHIJ', (letter, row) => {
  const wing = [3, 3, 4, 4, 5, 5, 5, 5, 5, 5][row]
  return Array.from({ length: 2 * wing + 8 }, (_, i) => {
    const block = i < wing ? 'left' : i < wing + 8 ? 'middle' : 'right'
    return {
      id: letter + (i + 1),
      letter,
      row,
      block,
      number: i + 1,
      offset: i - wing - 3.5 + (block === 'middle' ? 0 : block === 'left' ? -0.88 : 0.88),
      zone: row < 3 ? 'Front' : row < 7 ? 'Center' : 'Rear',
    }
  })
})
export const seats = rows.flat()
export const byId = new Map(seats.map((seat) => [seat.id, seat]))
export function total(ids: string[]) {
  return ids.reduce((sum, id) => sum + prices[byId.get(id)!.zone], 0)
}
export function initialSales(show: Show) {
  // Fictional pairs and groups keep every session reproducible.
  const groups = {
    friday:
      'A1 A2 A6 A7 A8 A12 B5 B6 B7 B10 B11 B13 B14 C2 C3 C7 C8 C11 C12 C14 C15 C16 D1 D4 D5 D6 D11 D12 D15 E2 E3 E6 E12 E13 E17 E18 F4 F5 F8 F9 F14 F15 G1 G2 G3 G10 G11 G12 G17 H6 H7 H8 H14 H16 I2 I3 I9 I10 I14 I15 I16 J5 J8 J12 J13 J17',
    matinee:
      'A3 A7 A8 A10 A11 B2 B4 B5 B6 C2 C3 C7 C9 C10 C14 D3 D7 D8 D9 D10 D11 D13 D15 E2 E3 E5 E9 E10 E12 E14 E15 F1 F2 F7 F11 F13 G6 G7 G10 G11 G16 G17 H3 H4 H9 I9 I10 J1 J13 J14',
    saturday:
      'A2 A3 A4 A5 A6 A7 A8 A10 A11 A13 A14 B2 B5 B6 B8 B9 B10 B11 B12 C3 C4 C5 C6 C9 C10 C11 C16 D1 D2 D5 D6 D7 D9 D10 D11 D13 D14 E2 E3 E5 E7 E9 E10 E11 E12 E13 E15 E16 E17 F5 F6 F7 F8 F10 F11 F13 F15 F16 G3 G4 G10 G11 G12 G15 G17 G18 H2 H3 H4 H8 H10 H11 H14 H15 I8 I9 I10 I11 I15 I16 J4 J5 J6 J7 J12',
  }
  return groups[show].split(' ')
}

export function suggest(size: number, unavailable: string[], zone?: Zone): string[] {
  if (!Number.isInteger(size) || size < 1 || size > maxParty) return []
  const excluded = new Set(unavailable)
  let best: Seat[] = []
  let score = Infinity
  for (const row of rows) {
    for (let i = 0; i <= row.length - size; i++) {
      const group = row.slice(i, i + size)
      if (zone && group[0].zone !== zone) continue
      if (group.some((s) => s.block !== group[0].block || excluded.has(s.id))) continue
      const cost = Math.abs(group[0].offset + (size - 1) / 2) + Math.abs(group[0].row - 4) * 1.25
      if (cost < score) {
        score = cost
        best = group
      }
    }
  }
  return best.map((s) => s.id)
}
