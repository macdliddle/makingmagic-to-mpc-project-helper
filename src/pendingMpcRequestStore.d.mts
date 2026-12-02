export interface PendingMpcRequestRecord {
  requestId: string
  appTabId: number
  mpcTabId: number
  appOrigin: string
  expiresAt: number
  updatedAt?: number
  phase: 'review' | 'uploading' | 'uncertain'
  attempts?: number
  request: Record<string, unknown>
  settings?: Record<string, unknown>
}

export interface PendingMpcRequestStore {
  put(record: PendingMpcRequestRecord): Promise<PendingMpcRequestRecord>
  get(requestId: string): Promise<PendingMpcRequestRecord | undefined>
  findForMpcTab(mpcTabId: number, now?: number): Promise<PendingMpcRequestRecord | undefined>
  pruneExpired(now?: number): Promise<number>
  delete(requestId: string): Promise<void>
}

export function createPendingMpcRequestStore(indexedDBRef?: IDBFactory): PendingMpcRequestStore
