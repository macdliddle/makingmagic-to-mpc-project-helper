const DB_NAME = 'mpc-project-helper-local'
const DB_VERSION = 2
const STORE_NAME = 'pending-print-requests'
const ASSET_STORE_NAME = 'pending-print-assets'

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
          if (!db.objectStoreNames.contains(ASSET_STORE_NAME)) {
            const assets = db.createObjectStore(ASSET_STORE_NAME, { keyPath: ['requestId', 'assetId'] })
            assets.createIndex('by-request', 'requestId', { unique: false })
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

  const transact = async (mode, run, storeName = STORE_NAME) => {
    const db = await database()
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode)
      let result
      const done = transactionDone(transaction)
      try {
        const request = run(transaction.objectStore(storeName))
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
    putAsset(requestId, assetId, dataUrl, byteLength) {
      return transact('readwrite', store => store.put({ requestId, assetId, dataUrl, byteLength, storedAt: Date.now() }), ASSET_STORE_NAME)
    },
    async getAsset(requestId, assetId) {
      return transact('readonly', store => store.get([requestId, assetId]), ASSET_STORE_NAME)
    },
    async hasAssets(requestId, assetIds) {
      const keys = await transact('readonly', store => store.index('by-request').getAllKeys(requestId), ASSET_STORE_NAME)
      const storedIds = new Set(keys.map(key => Array.isArray(key) ? key[1] : undefined))
      return assetIds.every(assetId => storedIds.has(assetId))
    },
    async countAssets(requestId) {
      return transact('readonly', store => store.index('by-request').count(requestId), ASSET_STORE_NAME)
    },
    async deleteAssets(requestId) {
      const keys = await transact('readonly', store => store.index('by-request').getAllKeys(requestId), ASSET_STORE_NAME)
      if (keys.length) await transact('readwrite', store => { keys.forEach(key => store.delete(key)); return undefined }, ASSET_STORE_NAME)
    },
    async findForMpcTab(mpcTabId, now = Date.now()) {
      const records = await transact('readonly', store => store.index('by-mpc-tab').getAll(mpcTabId))
      const record = records.filter(item => item.expiresAt > now).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0]
      const expired = records.filter(item => item.expiresAt <= now && item.phase !== 'uploading' && item.phase !== 'uncertain')
      if (expired.length) {
        await transact('readwrite', store => {
          expired.forEach(item => store.delete(item.requestId))
          return undefined
        })
      }
      return record
    },
    async findUnresolved() {
      const records = await transact('readonly', store => store.getAll())
      return records
        .filter(item => item.phase === 'uploading' || item.phase === 'uncertain')
        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0]
    },
    async pruneExpired(now = Date.now()) {
      const records = await transact('readonly', store => store.getAll())
      const expired = records.filter(item => item.expiresAt <= now && item.phase !== 'uploading' && item.phase !== 'uncertain')
      if (!expired.length) return 0
      await transact('readwrite', store => {
        expired.forEach(item => store.delete(item.requestId))
        return undefined
      })
      return expired.length
    },
    async delete(requestId) {
      await this.deleteAssets(requestId)
      return transact('readwrite', store => store.delete(requestId))
    },
  }
}
