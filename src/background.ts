export {}

import { isAllowedCardEditorUrl, isCardEditorPrintRequest, isPngDataUrl, isProjectResult, MAX_SINGLE_IMAGE_BYTES, MPC_BRIDGE_MESSAGE, MPC_SITE_ORIGINS } from './bridgeProtocol.mjs'
import { createFirefoxActionClickHandler, installFirefoxEditorAutoconnect } from './firefoxAction.mjs'
import { createPendingMpcRequestStore, type PendingMpcRequestRecord } from './pendingMpcRequestStore.mjs'
import { normalizeMpcHomepageBanners } from './mpcBannerData.mjs'

const matches = chrome.runtime.getManifest().content_scripts?.flatMap(script => script.matches ?? []) ?? []
type ActivePendingRequest = PendingMpcRequestRecord & { timeout: ReturnType<typeof setTimeout> }
const pendingBridgeRequests = new Map<string, ActivePendingRequest>()
const pendingRequestStore = createPendingMpcRequestStore()
const BRIDGE_REQUEST_TTL_MS = 20 * 60 * 1000
const MPC_ENTRY_URL = 'https://www.makeplayingcards.com/'
// Diagnostics remain available in development, but are stripped from the
// production store bundles to avoid exposing browsing metadata in user consoles.
const DEBUG = import.meta.env.DEV
const debug = (stage: string, details: Record<string, unknown> = {}) => {
  if (DEBUG) console.log('[makingmagic-to-mpc-project-helper]', stage, details)
}
const safeDiagnosticError = (error: unknown) => String(error instanceof Error ? error.message : error)
  .replace(/https?:\/\/[^\s)'"<>]+/gu, value => {
    try { return new URL(value).origin }
    catch { return '[url]' }
  })
  .slice(0, 160)

function getOrigin(value?: string) {
  try { return value ? new URL(value).origin : '' } catch { return '' }
}

function deliverToApp(appTabId: number, appOrigin: string, message: unknown) {
  notifyApp(appTabId, appOrigin, message)
}

function notifyApp(appTabId: number, appOrigin: string, message: unknown) {
  void chrome.tabs.get(appTabId).then(tab => {
    if (getOrigin(tab.url) !== appOrigin || !isAllowedCardEditorUrl(tab.url)) return
    return chrome.tabs.sendMessage(appTabId, message, { frameId: 0 })
  }).catch(() => undefined)
}

function focusMpcTab(tab: chrome.tabs.Tab) {
  if (tab.id === undefined) return Promise.resolve()
  const focusWindow = tab.windowId === undefined
    ? Promise.resolve()
    : chrome.windows.update(tab.windowId, { focused: true })
  return focusWindow
    .then(() => chrome.tabs.update(tab.id!, { active: true }))
    .then(() => debug('mpc_tab_focused', { tabId: tab.id, windowId: tab.windowId ?? null, origin: getOrigin(tab.url) }))
    .catch(error => debug('mpc_tab_focus_failed', { tabId: tab.id, error: safeDiagnosticError(error) }))
}

function activatePendingRequest(record: PendingMpcRequestRecord) {
  const prior = pendingBridgeRequests.get(record.requestId)
  if (prior) clearTimeout(prior.timeout)
  const timeout = setTimeout(() => {
    const current = pendingBridgeRequests.get(record.requestId)
    if (current?.phase === 'uploading' || current?.phase === 'uncertain') {
      debug('unresolved_project_retained_after_timeout', { requestId: record.requestId, phase: current.phase })
      return
    }
    expireBridgeRequest(record.requestId, 'MPC project setup expired. Start the print request again from Card Editor.')
  }, Math.max(0, record.expiresAt - Date.now()))
  const active = { ...record, timeout }
  pendingBridgeRequests.set(record.requestId, active)
  return active
}

function persistPendingRequest(pending: ActivePendingRequest) {
  const { timeout: _timeout, ...record } = pending
  return pendingRequestStore.put(record)
}

function projectSettingsMessage(pending: PendingMpcRequestRecord) {
  return {
    channel: MPC_BRIDGE_MESSAGE,
    type: 'open-project-settings',
    requestId: pending.requestId,
    returnToTabId: pending.appTabId,
    name: pending.request.name,
    count: pending.request.count,
    frontDataUrl: pending.request.frontDataUrl,
    backDataUrl: pending.request.backDataUrl,
    assets: pending.request.assets,
    cards: pending.request.cards,
    resumePhase: pending.phase,
    resumeSettings: pending.settings,
  }
}

async function restorePendingRequestForTab(tabId: number) {
  await pendingRequestStore.pruneExpired()
  const record = await pendingRequestStore.findForMpcTab(tabId)
  if (!record) return
  activatePendingRequest(record)
  debug('pending_request_restored_after_mpc_reload', { tabId, requestId: record.requestId, phase: record.phase })
  if (record.phase === 'transferring') return
  try {
    await sendToMpcWhenReady(tabId, projectSettingsMessage(record))
  } catch (error) {
    debug('pending_request_restore_failed', { tabId, requestId: record.requestId, error: safeDiagnosticError(error) })
  }
}

function pngDataUrlByteLength(value: string) {
  const encoded = value.slice(value.indexOf(',') + 1)
  return Math.floor(encoded.length * 3 / 4) - (encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0)
}

async function openMpcPopupTab() {
  const availableHeight = typeof screen !== 'undefined' && Number.isFinite(screen.availHeight) && screen.availHeight > 0 ? screen.availHeight : 1440
  const popupHeight = Math.round(availableHeight * 0.8) || 1152
  const popup = await chrome.windows.create({
    url: MPC_ENTRY_URL,
    type: 'popup',
    width: 1534,
    height: popupHeight,
    focused: true,
  })
  if (popup.id === undefined) throw new Error('mpc_popup_missing_window_id')
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const tabs = await chrome.tabs.query({ windowId: popup.id })
    const target = tabs.find(tab => tab.id !== undefined && MPC_SITE_ORIGINS.has(getOrigin(tab.url)))
    if (target) {
      debug('mpc_popup_opened', { tabId: target.id, windowId: popup.id, origin: getOrigin(target.url) })
      return target
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  throw new Error('mpc_popup_did_not_reach_supported_origin')
}

async function sendToMpcWhenReady(tabId: number, message: unknown) {
  let lastError: unknown
  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      return await chrome.tabs.sendMessage(tabId, message)
    } catch (error) {
      lastError = error
      await new Promise(resolve => setTimeout(resolve, 100))
    }
  }
  throw lastError ?? new Error('mpc_content_script_unavailable')
}

function expireBridgeRequest(requestId: string, error: string) {
  const pending = pendingBridgeRequests.get(requestId)
  if (!pending) return
  pendingBridgeRequests.delete(requestId)
  clearTimeout(pending.timeout)
  void sendToMpcWhenReady(pending.mpcTabId, { channel: MPC_BRIDGE_MESSAGE, type: 'dismiss-project-loading', requestId })
    .catch(storageError => debug('mpc_project_loading_dismiss_failed', { requestId, error: safeDiagnosticError(storageError) }))
  void pendingRequestStore.delete(requestId).catch(storageError => debug('pending_request_cleanup_failed', { requestId, error: safeDiagnosticError(storageError) }))
  deliverToApp(pending.appTabId, pending.appOrigin, {
    channel: MPC_BRIDGE_MESSAGE,
    type: 'failed',
    requestId,
    error,
  })
}

chrome.runtime.onMessage.addListener((message: any, sender, sendResponse) => {
  if (message?.channel !== MPC_BRIDGE_MESSAGE) return

  if (message.type === 'bridge-health-check') {
    const appOrigin = getOrigin(sender.url)
    const allowed = isAllowedCardEditorUrl(sender.url)
    debug('health_check_received', { tabId: sender.tab?.id ?? null, origin: appOrigin || null, allowlisted: allowed })
    if (!sender.tab?.id || !allowed) {
      sendResponse({ ready: false })
      return
    }
    sendResponse({ ready: true, extensionVersion: chrome.runtime.getManifest().version, bridgeProtocolVersion: 1 })
    return
  }

  if (message.type === 'mpc-helper-ready') {
    const tabId = sender.tab?.id
    const origin = getOrigin(sender.url)
    if (tabId === undefined || !MPC_SITE_ORIGINS.has(origin)) {
      sendResponse({ ready: false })
      return
    }
    void restorePendingRequestForTab(tabId)
      .then(() => sendResponse({ ready: true }))
      .catch(error => {
        debug('pending_request_restore_lookup_failed', { tabId, error: safeDiagnosticError(error) })
        sendResponse({ ready: false })
      })
    return true
  }

  if (message.type === 'mpc-page-loading-ready') {
    const tabId = sender.tab?.id
    const origin = getOrigin(sender.url)
    if (tabId === undefined || !MPC_SITE_ORIGINS.has(origin)) {
      sendResponse({ active: false })
      return
    }
    void pendingRequestStore.findForMpcTab(tabId)
      .then(pending => sendResponse(pending ? { active: true, requestId: pending.requestId } : { active: false }))
      .catch(error => {
        debug('loading_overlay_lookup_failed', { tabId, error: safeDiagnosticError(error) })
        sendResponse({ active: false })
      })
    return true
  }

  if (message.type === 'mpc-homepage-banners') {
    const origin = getOrigin(sender.url)
    if (sender.tab?.id === undefined || !MPC_SITE_ORIGINS.has(origin)) {
      sendResponse({ banners: [], settings: null })
      return
    }
    void (async () => {
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), 5000)
      try {
        const response = await fetch('https://api.makingmagic.ca/api/settings', {
          method: 'GET',
          cache: 'no-store',
          credentials: 'omit',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        })
        if (!response.ok) throw new Error(`settings_http_${response.status}`)
        const body = await response.text()
        if (body.length > 256 * 1024) throw new Error('settings_response_too_large')
        sendResponse(normalizeMpcHomepageBanners(JSON.parse(body)))
      } catch (error) {
        debug('homepage_banner_fetch_failed', { error: safeDiagnosticError(error) })
        sendResponse({ banners: [], settings: null })
      } finally {
        clearTimeout(timeout)
      }
    })()
    return true
  }

  if (message.type === 'mpc-open-makingmagic-banner') {
    const origin = getOrigin(sender.url)
    const bannerKey = typeof message.bannerKey === 'string' ? message.bannerKey.trim().slice(0, 200) : ''
    const bannerIndex = Number(message.bannerIndex)
    if (sender.tab?.id === undefined || !MPC_SITE_ORIGINS.has(origin) || !bannerKey || !Number.isInteger(bannerIndex) || bannerIndex < 0 || bannerIndex > 5) {
      sendResponse({ opened: false })
      return
    }
    const target = new URL('https://www.makingmagic.ca/')
    target.searchParams.set('mpcBanner', bannerKey)
    target.searchParams.set('mpcBannerIndex', String(bannerIndex))
    void chrome.tabs.create({ url: target.href, active: true })
      .then(() => sendResponse({ opened: true }))
      .catch(error => {
        debug('makingmagic_banner_tab_open_failed', { error: safeDiagnosticError(error) })
        sendResponse({ opened: false })
      })
    return true
  }

  if (message.type === 'mpc-upload-started') {
    const tabId = sender.tab?.id
    void (async () => {
      const pending = pendingBridgeRequests.get(message.requestId)
        ?? await pendingRequestStore.get(message.requestId).then(record => record ? activatePendingRequest(record) : undefined)
      const acknowledgedRetry = message.retryConfirmed === true && (pending?.phase === 'uploading' || pending?.phase === 'uncertain')
      if (tabId === undefined || !pending || pending.mpcTabId !== tabId || (pending.phase !== 'review' && !acknowledgedRetry)) {
        debug('mpc_upload_phase_rejected', { tabId: tabId ?? null, requestId: message.requestId, requestFound: Boolean(pending), phase: pending?.phase ?? null, tabMatches: pending?.mpcTabId === tabId })
        sendResponse({ accepted: false })
        return
      }
      const updated = { ...pending, phase: 'uploading' as const, settings: message.settings, attempts: (pending.attempts ?? 0) + 1 }
      try {
        await persistPendingRequest(updated)
        activatePendingRequest(updated)
        debug('mpc_upload_phase_persisted', { tabId, requestId: pending.requestId })
        notifyApp(pending.appTabId, pending.appOrigin, { channel: MPC_BRIDGE_MESSAGE, type: 'upload-started', requestId: pending.requestId })
        sendResponse({ accepted: true })
      } catch (error) {
        debug('mpc_upload_phase_persist_failed', { tabId, requestId: pending.requestId, error: safeDiagnosticError(error) })
        sendResponse({ accepted: false })
      }
    })().catch(error => {
      debug('mpc_upload_phase_lookup_failed', { tabId: tabId ?? null, requestId: message.requestId, error: safeDiagnosticError(error) })
      sendResponse({ accepted: false })
    })
    return true
  }

  if (message.type === 'card-editor-mpc-asset-transfer') {
    const appTabId = sender.tab?.id
    const appOrigin = getOrigin(sender.url)
    if (appTabId === undefined || !isAllowedCardEditorUrl(sender.url) || !isPngDataUrl(message.dataUrl)) {
      sendResponse({ accepted: false, error: 'The artwork transfer was not valid for this Card Editor origin.' })
      return
    }
    void (async () => {
      const pending = pendingBridgeRequests.get(message.requestId)
        ?? await pendingRequestStore.get(message.requestId).then(record => record ? activatePendingRequest(record) : undefined)
      const asset = pending?.request.assets?.find((item: any) => item.id === message.assetId)
      const dataUrlBytes = pngDataUrlByteLength(message.dataUrl)
      if (!pending || pending.phase !== 'transferring' || pending.appTabId !== appTabId || pending.appOrigin !== appOrigin
        || !asset || dataUrlBytes !== asset.byteLength || dataUrlBytes > MAX_SINGLE_IMAGE_BYTES) {
        if (pending?.appTabId === appTabId && pending.appOrigin === appOrigin && pending.phase === 'transferring') {
          expireBridgeRequest(pending.requestId, 'The local image did not match the print request. Start again from Card Editor; no MPC upload was started.')
        }
        sendResponse({ accepted: false, error: 'This image does not match an active MPC request.' })
        return
      }
      try {
        await pendingRequestStore.putAsset(pending.requestId, message.assetId, message.dataUrl, dataUrlBytes)
        const assetCount = pending.request.assets.length
        const storedAssetCount = await pendingRequestStore.countAssets(pending.requestId)
        const ready = storedAssetCount === assetCount
        if (ready) {
          const review = { ...pending, phase: 'review' as const }
          await persistPendingRequest(review)
          activatePendingRequest(review)
          await sendToMpcWhenReady(review.mpcTabId, projectSettingsMessage(review))
          notifyApp(review.appTabId, review.appOrigin, { channel: MPC_BRIDGE_MESSAGE, type: 'accepted', requestId: review.requestId })
          debug('all_artwork_assets_stored', { requestId: review.requestId, uniqueImageCount: assetCount })
        }
        sendResponse({ accepted: true, ready })
      } catch (error) {
        const quotaFailure = error instanceof DOMException && error.name === 'QuotaExceededError'
        expireBridgeRequest(pending.requestId, quotaFailure
          ? 'Firefox ran out of local extension storage while preparing the images. Free browser storage space and retry; no MPC upload was started.'
          : 'Local image transfer failed before MPC upload. Start a new request from Card Editor.')
        sendResponse({ accepted: false, error: error instanceof DOMException && error.name === 'QuotaExceededError'
          ? 'Firefox ran out of local extension storage. Free browser storage space and retry; no MPC upload was started.'
          : 'MakingMagic to MPC Project Helper 2.205.0 could not save this image locally. No MPC upload was started.' })
      }
    })().catch(error => {
      debug('artwork_asset_transfer_failed', { requestId: message.requestId, error: safeDiagnosticError(error) })
      sendResponse({ accepted: false, error: 'MakingMagic to MPC Project Helper 2.205.0 could not save this image locally. No MPC upload was started.' })
    })
    return true
  }

  if (message.type === 'mpc-get-print-asset') {
    const tabId = sender.tab?.id
    const origin = getOrigin(sender.url)
    if (tabId === undefined || !MPC_SITE_ORIGINS.has(origin) || typeof message.requestId !== 'string' || typeof message.assetId !== 'string') {
      sendResponse({ asset: null })
      return
    }
    void (async () => {
      const pending = pendingBridgeRequests.get(message.requestId)
        ?? await pendingRequestStore.get(message.requestId).then(record => record ? activatePendingRequest(record) : undefined)
      const declared = pending?.request.assets?.find((item: any) => item.id === message.assetId)
      if (!pending || pending.mpcTabId !== tabId || !['review', 'uploading', 'uncertain'].includes(pending.phase) || !declared) {
        sendResponse({ asset: null })
        return
      }
      const stored = await pendingRequestStore.getAsset(message.requestId, message.assetId)
      sendResponse({ asset: stored?.byteLength === declared.byteLength ? stored.dataUrl : null })
    })().catch(error => {
      debug('mpc_asset_retrieval_failed', { tabId, requestId: message.requestId, error: safeDiagnosticError(error) })
      sendResponse({ asset: null })
    })
    return true
  }

  if (message.type === 'card-editor-mpc-request') {
    const appOrigin = getOrigin(sender.url)
    if (!sender.tab?.id || !isAllowedCardEditorUrl(sender.url) || !isCardEditorPrintRequest({ ...message, type: 'print-request' })) {
      sendResponse({ accepted: false, error: 'The Card Editor origin or request is not authorized.' })
      return
    }
    const appTabId = sender.tab.id
    if (pendingBridgeRequests.has(message.requestId)) {
      sendResponse({ accepted: false, error: 'That MPC print request is already active.' })
      return
    }
    void chrome.tabs.query({}).then(async tabs => {
      const unresolved = await pendingRequestStore.findUnresolved()
      if (unresolved) {
        sendResponse({ accepted: false, error: 'A previous MPC upload has an unknown result. Check MPC Saved Projects before starting another project to avoid a duplicate.' })
        return
      }
      const candidates = tabs.filter(tab => tab.id !== undefined && MPC_SITE_ORIGINS.has(getOrigin(tab.url)))
      const target = candidates.find(tab => tab.active) ?? candidates[0] ?? await openMpcPopupTab()
      const targetTabId = target.id
      if (targetTabId === undefined) throw new Error('mpc_tab_missing_id')
      const outstanding = await pendingRequestStore.findForMpcTab(targetTabId)
      if (outstanding) {
        sendResponse({ accepted: false, error: 'Another MPC artwork transfer is still active. Wait for it to finish or close the MPC window, then retry.' })
        return
      }
      await focusMpcTab(target)
      const pending = activatePendingRequest({
        requestId: message.requestId,
        appTabId,
        mpcTabId: targetTabId,
        appOrigin,
        expiresAt: Date.now() + BRIDGE_REQUEST_TTL_MS,
        phase: 'transferring',
        request: {
          name: message.name,
          count: message.count,
          frontDataUrl: message.frontDataUrl,
          backDataUrl: message.backDataUrl,
          assets: message.assets,
          cards: message.cards,
        },
      })
      try {
        await persistPendingRequest(pending)
        void sendToMpcWhenReady(targetTabId, { channel: MPC_BRIDGE_MESSAGE, type: 'show-project-loading', requestId: pending.requestId })
          .then(() => debug('mpc_project_loading_shown', { tabId: targetTabId, requestId: pending.requestId }))
          .catch(error => debug('mpc_project_loading_show_failed', { tabId: targetTabId, requestId: pending.requestId, error: safeDiagnosticError(error) }))
        sendResponse({ accepted: true, transferStarted: true })
      } catch {
        pendingBridgeRequests.delete(message.requestId)
        clearTimeout(pending.timeout)
        sendResponse({ accepted: false, error: 'The helper could not safely start this artwork transfer. No MPC upload was started.' })
      }
    }).catch(error => {
      debug('mpc_tab_resolution_failed', { error: safeDiagnosticError(error) })
      sendResponse({ accepted: false, error: 'Firefox could not open a supported MPC page. Check the MakingMagic to MPC Project Helper 2.205.0 site permissions and try again.' })
    })
    return true
  }

  if (message.type === 'mpc-project-result') {
    const senderOrigin = getOrigin(sender.url)
    const senderTabId = sender.tab?.id
    if (senderTabId === undefined || !MPC_SITE_ORIGINS.has(senderOrigin) || !isProjectResult(message.result)) {
      sendResponse({ accepted: false })
      return
    }
    void (async () => {
      const pending = pendingBridgeRequests.get(message.requestId) ?? await pendingRequestStore.get(message.requestId).then(record => record ? activatePendingRequest(record) : undefined)
      if (!pending || pending.mpcTabId !== senderTabId) {
        sendResponse({ accepted: false })
        return
      }
      let result = message.result
      if (message.result.type === 'failed' && pending.phase === 'uploading') {
        const uncertain = { ...pending, phase: 'uncertain' as const }
        await persistPendingRequest(uncertain)
        activatePendingRequest(uncertain)
        result = {
          ...message.result,
          error: 'MPC upload status is unknown. Check MPC Saved Projects before trying again to avoid creating a duplicate.',
        }
      } else {
        pendingBridgeRequests.delete(message.requestId)
        clearTimeout(pending.timeout)
        await pendingRequestStore.delete(message.requestId)
      }
      deliverToApp(pending.appTabId, pending.appOrigin, { channel: MPC_BRIDGE_MESSAGE, ...result, type: result.type })
      sendResponse({ accepted: true })
    })().catch(error => {
      debug('project_result_persist_failed', { requestId: message.requestId, error: safeDiagnosticError(error) })
      sendResponse({ accepted: false })
    })
    return true
  }

  if (message.type === 'mpc-window-action') {
    const appOrigin = getOrigin(sender.url)
    const appTabId = sender.tab?.id
    if (appTabId === undefined || !isAllowedCardEditorUrl(sender.url) || !['focus', 'cancel'].includes(message.action) || typeof message.requestId !== 'string') {
      sendResponse({ accepted: false })
      return
    }
    void (async () => {
      const pending = pendingBridgeRequests.get(message.requestId)
        ?? await pendingRequestStore.get(message.requestId).then(record => record ? activatePendingRequest(record) : undefined)
      if (!pending || pending.appTabId !== appTabId || pending.appOrigin !== appOrigin) {
        sendResponse({ accepted: false })
        return
      }
      if (message.action === 'focus') {
        const tab = await chrome.tabs.get(pending.mpcTabId)
        if (!MPC_SITE_ORIGINS.has(getOrigin(tab.url))) { sendResponse({ accepted: false }); return }
        await focusMpcTab(tab)
        sendResponse({ accepted: true })
        return
      }
      if (pending.phase !== 'transferring' && pending.phase !== 'review') {
        sendResponse({ accepted: false })
        return
      }
      await sendToMpcWhenReady(pending.mpcTabId, { channel: MPC_BRIDGE_MESSAGE, type: 'cancel-mpc-project', requestId: pending.requestId })
      pendingBridgeRequests.delete(pending.requestId)
      clearTimeout(pending.timeout)
      await pendingRequestStore.delete(pending.requestId)
      notifyApp(pending.appTabId, pending.appOrigin, { channel: MPC_BRIDGE_MESSAGE, type: 'cancelled', requestId: pending.requestId })
      sendResponse({ accepted: true })
    })().catch(error => {
      debug('mpc_window_action_failed', { requestId: message.requestId, action: message.action, error: safeDiagnosticError(error) })
      sendResponse({ accepted: false })
    })
    return true
  }
})

chrome.tabs.onRemoved.addListener(tabId => {
  for (const [requestId, pending] of pendingBridgeRequests) {
    if (pending.appTabId === tabId) {
      clearTimeout(pending.timeout)
      pendingBridgeRequests.delete(requestId)
      void pendingRequestStore.delete(requestId).catch(error => debug('pending_request_cleanup_failed', { requestId, error: safeDiagnosticError(error) }))
    } else if (pending.mpcTabId === tabId) {
      if (pending.phase === 'uploading' || pending.phase === 'uncertain') {
        const uncertain = { ...pending, phase: 'uncertain' as const }
        void persistPendingRequest(uncertain).then(() => {
          activatePendingRequest(uncertain)
          notifyApp(pending.appTabId, pending.appOrigin, {
            channel: MPC_BRIDGE_MESSAGE,
            type: 'failed',
            requestId,
            error: 'The MPC window closed after upload began, so project status is unknown. Check MPC Saved Projects before trying again to avoid creating a duplicate.',
          })
        }).catch(error => debug('uncertain_project_state_persist_failed', { requestId, error: safeDiagnosticError(error) }))
      } else {
        expireBridgeRequest(requestId, 'The MPC tab was closed before upload began.')
      }
    }
  }
})

chrome.runtime.onStartup.addListener(() => {
  void pendingRequestStore.pruneExpired().catch(error => debug('pending_request_expiration_cleanup_failed', { error: safeDiagnosticError(error) }))
})

if (!__FIREFOX__) {
  // Chrome can enable the action declaratively without watching tab events.
  const conditions = matches.filter(match => MPC_SITE_ORIGINS.has(getOrigin(match.replace(/\*$/, '')))).map(match => new chrome.declarativeContent.PageStateMatcher({
    pageUrl: { urlMatches: match },
  }))

  chrome.runtime.onInstalled.addListener(() => {
    chrome.action.disable()
    chrome.declarativeContent.onPageChanged.removeRules(undefined, () => {
      chrome.declarativeContent.onPageChanged.addRules([{
        conditions,
        actions: [new chrome.declarativeContent.ShowAction()],
      }])
    })
  })
} else {
  // Register the toolbar listener synchronously before any enablement or tab
  // setup. Firefox MV3 can suspend and restart this event page between events.
  const handleFirefoxActionClick = createFirefoxActionClickHandler({
    chromeApi: chrome,
    allowedCardEditorUrl: isAllowedCardEditorUrl,
    mpcSiteOrigins: MPC_SITE_ORIGINS,
    debug,
  })
  chrome.action.onClicked.addListener(tab => { void handleFirefoxActionClick(tab) })
  installFirefoxEditorAutoconnect({ chromeApi: chrome, allowedCardEditorUrl: isAllowedCardEditorUrl, debug })

  // Keep the toolbar action available: without Card Editor host permissions,
  // Firefox may hide tab.url until the activeTab click grants temporary access.
  // The registered click handler performs the exact-origin check before any
  // script injection. Tabs are enabled by ID only; their URLs are not read.
  try {
    void chrome.action.enable().catch(error => debug('action_enable_failed', { error: safeDiagnosticError(error) }))
    const query = chrome.tabs.query({}, tabs => tabs.forEach(tab => {
      if (tab.id !== undefined) void chrome.action.enable(tab.id).catch(error => debug('tab_action_enable_failed', { tabId: tab.id, error: safeDiagnosticError(error) }))
    }))
    void query.catch(error => debug('tab_query_failed', { error: safeDiagnosticError(error) }))
    chrome.tabs.onCreated.addListener(tab => {
      if (tab.id !== undefined) void chrome.action.enable(tab.id).catch(error => debug('new_tab_action_enable_failed', { tabId: tab.id, error: safeDiagnosticError(error) }))
    })
  } catch (error) {
    debug('action_setup_failed', { error: safeDiagnosticError(error) })
  }

}

if (!__FIREFOX__) {
  chrome.action.onClicked.addListener(tab => {
    if (tab.id === undefined) return
    chrome.tabs.sendMessage(tab.id, { message: 'show' })
  })
}
