const DB_NAME = 'mpc-project-helper-local'
const DB_VERSION = 1
const STORE_NAME = 'pending-print-requests'

function transactionDone(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'))
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'))
  })
}

export function createPendingMpcRequestStore(indexedDBRef = globalThis.indexedDB) {
  let databasePromise

  const database = () => {
    if (!indexedDBRef) return Promise.reject(new Error('IndexedDB is unavailable'))
    if (!databasePromise) {
      databasePromise = new Promise((resolve, reject) => {
        const request = indexedDBRef.open(DB_NAME, DB_VERSION)
        request.onupgradeneeded = () => {
          const db = request.result
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            const store = db.createObjectStore(STORE_NAME, { keyPath: 'requestId' })
            store.createIndex('by-mpc-tab', 'mpcTabId', { unique: false })
          }
        }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error ?? new Error('Could not open pending request storage'))
        request.onblocked = () => reject(new Error('Pending request storage upgrade is blocked'))
      }).catch(error => {
        databasePromise = undefined
        throw error
      })
    }
    return databasePromise
  }

  const transact = async (mode, run) => {
    const db = await database()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(STORE_NAME, mode)
      let result
      const done = transactionDone(transaction)
      try {
        const request = run(transaction.objectStore(STORE_NAME))
        if (request) request.onsuccess = () => { result = request.result }
        done.then(() => resolve(result), reject)
      } catch (error) {
        transaction.abort()
        reject(error)
      }
    })
  }

  return {
    put(record) {
      const updated = { ...record, updatedAt: Date.now() }
      return transact('readwrite', store => store.put(updated)).then(() => updated)
    },
    async get(requestId) {
      return transact('readonly', store => store.get(requestId))
    },
    async findForMpcTab(mpcTabId, now = Date.now()) {
      const records = await transact('readonly', store => store.index('by-mpc-tab').getAll(mpcTabId))
      const record = records.filter(item => item.expiresAt > now).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0]
      const expired = records.filter(item => item.expiresAt <= now)
      if (expired.length) {
        await transact('readwrite', store => {
          expired.forEach(item => store.delete(item.requestId))
          return undefined
        })
      }
      return record
    },
    async pruneExpired(now = Date.now()) {
      const records = await transact('readonly', store => store.getAll())
      const expired = records.filter(item => item.expiresAt <= now)
      if (!expired.length) return 0
      await transact('readwrite', store => {
        expired.forEach(item => store.delete(item.requestId))
        return undefined
      })
      return expired.length
    },
    delete(requestId) {
      return transact('readwrite', store => store.delete(requestId))
    },
  }
}
