import type { Transport } from '../core/office.ts'
import { browserOffice } from './storage.ts'

export const hosted = import.meta.env.MODE === 'pages'
export const httpOffice: Transport = async (request) => {
  const reply = await fetch('/api/office', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(8000),
  })
  if (!reply.ok && reply.status !== 409) throw Error('Office unavailable')
  return reply.json()
}
export const request: Transport = hosted ? (input) => local(input) : httpOffice
let local: Transport = async (input) => {
  local = browserOffice(window.indexedDB)
  return local(input)
}
