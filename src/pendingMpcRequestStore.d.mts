export interface PendingMpcRequestRecord {
  requestId: string
  appTabId: number
  mpcTabId: number
  appOrigin: string
  expiresAt: number
  updatedAt?: number
  phase: 'transferring' | 'review' | 'uploading' | 'uncertain'
  attempts?: number
  request: {
    name: string
    count: number
    frontDataUrl?: string
    backDataUrl?: string
    assets: Array<{ id: string; byteLength: number }>
    cards: Array<{ name: string; count: number; frontAssetId: string; backAssetId: string }>
  }
  settings?: Record<string, unknown>
}

export interface PendingMpcRequestStore {
  put(record: PendingMpcRequestRecord): Promise<PendingMpcRequestRecord>
  get(requestId: string): Promise<PendingMpcRequestRecord | undefined>
  putAsset(requestId: string, assetId: string, dataUrl: string, byteLength: number): Promise<IDBValidKey>
  getAsset(requestId: string, assetId: string): Promise<{ requestId: string; assetId: string; dataUrl: string; byteLength: number } | undefined>
  hasAssets(requestId: string, assetIds: string[]): Promise<boolean>
  countAssets(requestId: string): Promise<number>
  deleteAssets(requestId: string): Promise<void>
  findForMpcTab(mpcTabId: number, now?: number): Promise<PendingMpcRequestRecord | undefined>
  findUnresolved(): Promise<PendingMpcRequestRecord | undefined>
  pruneExpired(now?: number): Promise<number>
  delete(requestId: string): Promise<void>
}

export function createPendingMpcRequestStore(indexedDBRef?: IDBFactory): PendingMpcRequestStore
