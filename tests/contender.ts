import { openOffice } from '../server/sqlite.ts'
import type { Command } from '../core/office.ts'
const db = openOffice(process.argv[2])
process.once('message', (command: Command) => {
  const result = db.execute(command)
  db.close()
  process.send!(result, () => process.disconnect())
})
process.send!('ready')
