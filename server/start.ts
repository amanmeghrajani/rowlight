import { mkdirSync } from 'node:fs'
import { createOfficeServer } from './api.ts'

if (!process.env.ROWLIGHT_DB) mkdirSync('.local', { recursive: true })
const port = Number(process.env.PORT ?? 4316)
const server = createOfficeServer(process.env.ROWLIGHT_DB ?? '.local/box-office.sqlite')
server.listen(port, '127.0.0.1', () => console.log(`Rowlight  http://127.0.0.1:${port}/`))
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close())
