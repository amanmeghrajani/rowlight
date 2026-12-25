import { DatabaseSync } from 'node:sqlite'
import { apply, empty, keyFor, type Ledger, type Command, type Reply } from '../core/office.ts'

export function openOffice(path: string, clock: () => number = Date.now) {
  const db = new DatabaseSync(path)
  db.exec(`
    PRAGMA busy_timeout = 4000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS performances (
      id TEXT PRIMARY KEY,
      ledger TEXT NOT NULL CHECK (json_valid(ledger))
    ) STRICT;
  `)
  const read = db.prepare('SELECT ledger FROM performances WHERE id = ?')
  const write = db.prepare(`INSERT INTO performances(id,ledger) VALUES (?,?)
    ON CONFLICT(id) DO UPDATE SET ledger = excluded.ledger`)
  return {
    execute(request: Command): Reply {
      const key = keyFor(request)
      db.exec('BEGIN IMMEDIATE')
      try {
        const row = read.get(key)
        const book: Ledger = row ? JSON.parse(String(row.ledger)) : empty()
        const revision = book.revision
        const result = apply(book, request, clock())
        if (revision !== book.revision) write.run(key, JSON.stringify(book))
        db.exec('COMMIT')
        return result
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    },
    close: () => db.close(),
  }
}
