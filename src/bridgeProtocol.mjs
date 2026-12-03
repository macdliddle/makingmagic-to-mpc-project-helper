export const MPC_BRIDGE_MESSAGE = 'mcc-card-editor-mpc-bridge-v1'

export const CARD_EDITOR_ORIGINS = new Set([
  'http://127.0.0.1:4174',
  'http://localhost:4174',
  'http://127.0.0.1:5173',
  'http://localhost:5173',
  'https://makingmagic.ca',
  'https://www.makingmagic.ca',
])

export const MPC_SITE_ORIGINS = new Set([
  'https://www.makeplayingcards.com',
  'https://www.printerstudio.co.uk',
  'https://www.printerstudio.com',
  'https://www.printerstudio.com.hk',
])

export function isAllowedCardEditorUrl(value) {
  try {
    const url = new URL(value)
    if (!CARD_EDITOR_ORIGINS.has(url.origin)) return false
    // The MakingMagic origin also hosts unrelated pages. Only the CCE SPA
    // route may use the extension bridge; localhost remains scoped by origin.
    if (url.origin === 'https://makingmagic.ca' || url.origin === 'https://www.makingmagic.ca') {
      return url.pathname === '/tools/card-editor' || url.pathname.startsWith('/tools/card-editor/')
    }
    return true
  }
  catch { return false }
}

// These are transport safety bounds for the extension bridge, not MPC's
// artwork limit. Images do not pass through MakingMagic servers.
export const MAX_IMAGE_DATA_URL_CHARS = 42 * 1024 * 1024
export const MAX_SINGLE_IMAGE_BYTES = 30 * 1024 * 1024

export function isUuid(value) {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export function isCardEditorBridgeProbe(value) {
  return value?.channel === MPC_BRIDGE_MESSAGE
    && value.type === 'bridge-probe'
    && isUuid(value.requestId)
}

export function isPngDataUrl(value) {
  return typeof value === 'string'
    && value.length <= MAX_IMAGE_DATA_URL_CHARS
    && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
}

function pngDataUrlByteLength(value) {
  const encoded = value.slice(value.indexOf(',') + 1)
  return Math.floor(encoded.length * 3 / 4) - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0)
}

export function isCardEditorAssetTransfer(value) {
  return value?.channel === MPC_BRIDGE_MESSAGE
    && value.type === 'asset-transfer'
    && isUuid(value.requestId)
    && typeof value.assetId === 'string'
    && value.assetId.length > 0
    && value.assetId.length <= 200
    && isPngDataUrl(value.dataUrl)
}

export function decodePngDataUrl(value) {
  if (!isPngDataUrl(value)) throw new Error('Invalid PNG data URL.')
  const encoded = value.slice(value.indexOf(',') + 1)
  const binary = atob(encoded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return bytes
}

export function isCardEditorPrintRequest(value) {
  if (!value || typeof value !== 'object') return false
  const cards = Array.isArray(value.cards) ? value.cards : null
  const assets = Array.isArray(value.assets) ? value.assets : null
  const assetMap = new Map()
  const assetsValid = assets !== null && assets.length >= 1 && assets.length <= 1008 && assets.every(asset => {
    if (!asset || typeof asset.id !== 'string' || asset.id.length < 1 || asset.id.length > 200 || assetMap.has(asset.id)) return false
    const byteLength = Number.isSafeInteger(asset.byteLength) ? asset.byteLength : isPngDataUrl(asset.dataUrl) ? pngDataUrlByteLength(asset.dataUrl) : 0
    if (byteLength < 1 || byteLength > MAX_SINGLE_IMAGE_BYTES) return false
    assetMap.set(asset.id, byteLength)
    return true
  })
  const referencedAssetIds = new Set()
  const normalizedCardsValid = cards !== null && cards.length >= 1 && cards.length <= 504 && assetsValid && cards.every(card => {
    if (!card || typeof card.name !== 'string' || card.name.trim().length < 1 || card.name.length > 120
      || !Number.isInteger(card.count) || card.count < 1 || card.count > 504
      || !assetMap.has(card.frontAssetId) || !assetMap.has(card.backAssetId)) return false
    referencedAssetIds.add(card.frontAssetId)
    referencedAssetIds.add(card.backAssetId)
    return true
  }) && referencedAssetIds.size === assetMap.size
  const legacyCardValid = typeof value.name === 'string' && value.name.trim().length > 0 && value.name.length <= 32
    && Number.isInteger(value.count) && value.count >= 1 && value.count <= 500
    && isPngDataUrl(value.frontDataUrl) && (value.backDataUrl === undefined || isPngDataUrl(value.backDataUrl))
  const legacyCardsValid = cards !== null && cards.length >= 1 && cards.length <= 100 && cards.every(card =>
    card && typeof card.name === 'string' && card.name.trim().length > 0 && card.name.length <= 120
    && Number.isInteger(card.count) && card.count >= 1 && card.count <= 500
    && isPngDataUrl(card.frontDataUrl) && (card.backDataUrl === undefined || isPngDataUrl(card.backDataUrl)))
  const physicalCount = normalizedCardsValid ? cards.reduce((sum, card) => sum + card.count, 0) : 0
  return value.channel === MPC_BRIDGE_MESSAGE && value.type === 'print-request' && isUuid(value.requestId)
    && (normalizedCardsValid || legacyCardsValid || legacyCardValid)
    && (!normalizedCardsValid || (Number.isInteger(value.count) && value.count === physicalCount && physicalCount <= 504))
}

export function isProjectResult(value) {
  if (!value || typeof value !== 'object' || !isUuid(value.requestId)) return false
  if (value.type === 'complete') {
    return Array.isArray(value.urls)
      && value.urls.length > 0
      && value.urls.length <= 50
      && value.urls.every(url => {
        try { return MPC_SITE_ORIGINS.has(new URL(url).origin) }
        catch { return false }
      })
  }
  return value.type === 'cancelled'
    || (value.type === 'failed' && typeof value.error === 'string' && value.error.length <= 240)
}
