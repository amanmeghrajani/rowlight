import { createServer, type IncomingMessage } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { command } from '../core/office.ts'
import { openOffice } from './sqlite.ts'

const content: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
}

async function parse(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const c of req) {
    bytes += c.length
    if (bytes > 4096) return
    chunks.push(c)
  }
  try {
    return command.safeParse(JSON.parse(Buffer.concat(chunks).toString())).data
  } catch {
    return
  }
}

export function createOfficeServer(database: string, root = 'dist', clock = Date.now) {
  const store = openOffice(database, clock)
  const server = createServer(async (req, res) => {
    const path = req.url?.split('?')[0] ?? ''
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    function fail(code: number, error: string) {
      res.writeHead(code, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error }))
    }
    try {
      if (path === '/api/office') {
        if (req.method !== 'POST') return fail(405, 'Use POST')
        if (req.headers['content-type']?.split(';')[0] !== 'application/json')
          return fail(415, 'Use JSON')
        if (Number(req.headers['content-length']) > 4096) return fail(413, 'Request too large')
        if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
          return fail(403, 'Expected same origin')
        const request = await parse(req)
        if (!request) return fail(400, 'Check your request')
        const reply = store.execute(request)
        res
          .writeHead(reply.result === 'ok' ? 200 : 409, { 'Content-Type': 'application/json' })
          .end(JSON.stringify(reply))
        return
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405, 'Use GET')
      const file = path === '/' ? '/index.html' : path
      const type = content[extname(file)]
      if (!type || !/^\/(?:assets\/)?[\w-]+\.[a-z0-9]+$/.test(file))
        return fail(404, 'Missing asset')
      const body = await readFile(join(root, file)).catch(() => null)
      if (!body) return fail(404, 'Missing asset')
      res.writeHead(200, { 'Content-Type': type }).end(body)
    } catch {
      fail(503, 'Try again shortly')
    }
  })
  server.on('close', store.close)
  return server
}
