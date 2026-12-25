import {
  apply,
  command,
  empty,
  keyFor,
  type Ledger,
  type Transport,
  type Reply,
} from '../core/office.ts'

const table = 'performances'

export function browserOffice(factory: IDBFactory, clock: () => number = Date.now): Transport {
  let opening: Promise<IDBDatabase> | undefined
  function open() {
    return new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open('rowlight:office:1', 1)
      request.onupgradeneeded = () => request.result.createObjectStore(table)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => {
          db.close()
          opening = undefined
        }
        db.onclose = () => {
          opening = undefined
        }
        resolve(db)
      }
    })
  }
  return async (raw) => {
    const input = command.parse(raw)
    const key = keyFor(input)
    const db = await (opening ??= open().catch((error) => {
      opening = undefined
      throw error
    }))
    return new Promise<Reply>((resolve, reject) => {
      // Competing tabs must queue *before* the read. No promises inside the transaction.
      const tx = db.transaction(table, 'readwrite')
      const store = tx.objectStore(table)
      const read = store.get(key)
      let reply: Reply
      read.onsuccess = () => {
        try {
          const book: Ledger = read.result ?? empty()
          const version = book.revision
          reply = apply(book, input, clock())
          if (version !== book.revision) store.put(book, key)
        } catch {
          tx.abort()
        }
      }
      tx.onabort = () => reject(tx.error ?? new Error('Storage unavailable'))
      tx.oncomplete = () => resolve(reply)
    })
  }
}
