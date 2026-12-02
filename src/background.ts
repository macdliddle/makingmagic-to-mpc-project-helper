export {}

import { CARD_EDITOR_ORIGINS, isAllowedCardEditorUrl, isCardEditorPrintRequest, isProjectResult, MPC_BRIDGE_MESSAGE, MPC_SITE_ORIGINS } from './bridgeProtocol.mjs'
import { createFirefoxActionClickHandler } from './firefoxAction.mjs'
import { createPendingMpcRequestStore, type PendingMpcRequestRecord } from './pendingMpcRequestStore.mjs'

const matches = chrome.runtime.getManifest().content_scripts?.flatMap(script => script.matches ?? []) ?? []
type ActivePendingRequest = PendingMpcRequestRecord & { timeout: ReturnType<typeof setTimeout> }
const pendingBridgeRequests = new Map<string, ActivePendingRequest>()
const pendingRequestStore = createPendingMpcRequestStore()
const BRIDGE_REQUEST_TTL_MS = 20 * 60 * 1000
const MPC_ENTRY_URL = 'https://www.makeplayingcards.com/'
// Temporary diagnostics for isolating the Firefox Card Editor handshake.
// Set false after runtime verification; logs contain only tab IDs, origins,
// boolean outcomes, and sanitized error text (never message payloads).
const DEBUG = true
const debug = (stage: string, details: Record<string, unknown> = {}) => {
  if (DEBUG) console.log('[mpc-helper]', stage, details)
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
  void chrome.tabs.get(appTabId).then(tab => {
    if (getOrigin(tab.url) !== appOrigin || !CARD_EDITOR_ORIGINS.has(appOrigin)) return
    const focusWindow = tab.windowId === undefined
      ? Promise.resolve()
      : chrome.windows.update(tab.windowId, { focused: true })
    return focusWindow
      .then(() => chrome.tabs.update(appTabId, { active: true }))
      .catch(error => debug('card_editor_focus_failed', { error: safeDiagnosticError(error) }))
      .then(() => chrome.tabs.sendMessage(appTabId, message, { frameId: 0 }))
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
  const timeout = setTimeout(() => expireBridgeRequest(record.requestId, 'MPC project setup expired. Start the print request again from Card Editor.'), Math.max(0, record.expiresAt - Date.now()))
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
  try {
    await sendToMpcWhenReady(tabId, projectSettingsMessage(record))
  } catch (error) {
    debug('pending_request_restore_failed', { tabId, requestId: record.requestId, error: safeDiagnosticError(error) })
  }
}

async function openMpcPopupTab() {
  const popup = await chrome.windows.create({
    url: MPC_ENTRY_URL,
    type: 'popup',
    width: 1180,
    height: 900,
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
    debug('health_check_received', { tabId: sender.tab?.id ?? null, origin: appOrigin || null, allowlisted: CARD_EDITOR_ORIGINS.has(appOrigin) })
    if (!sender.tab?.id || !CARD_EDITOR_ORIGINS.has(appOrigin)) {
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

  if (message.type === 'mpc-upload-started') {
    const tabId = sender.tab?.id
    const pending = pendingBridgeRequests.get(message.requestId)
    const acknowledgedRetry = message.retryConfirmed === true && (pending?.phase === 'uploading' || pending?.phase === 'uncertain')
    if (tabId === undefined || !pending || pending.mpcTabId !== tabId || (pending.phase !== 'review' && !acknowledgedRetry)) {
      sendResponse({ accepted: false })
      return
    }
    const updated = { ...pending, phase: 'uploading' as const, settings: message.settings, attempts: (pending.attempts ?? 0) + 1 }
    void persistPendingRequest(updated)
      .then(() => {
        activatePendingRequest(updated)
        debug('mpc_upload_phase_persisted', { tabId, requestId: pending.requestId })
        sendResponse({ accepted: true })
      })
      .catch(error => {
        debug('mpc_upload_phase_persist_failed', { tabId, requestId: pending.requestId, error: safeDiagnosticError(error) })
        sendResponse({ accepted: false })
      })
    return true
  }

  if (message.type === 'card-editor-mpc-request') {
    const appOrigin = getOrigin(sender.url)
    if (!sender.tab?.id || !CARD_EDITOR_ORIGINS.has(appOrigin) || !isCardEditorPrintRequest({ ...message, type: 'print-request' })) {
      sendResponse({ accepted: false, error: 'The Card Editor origin or request is not authorized.' })
      return
    }
    const appTabId = sender.tab.id
    if (pendingBridgeRequests.has(message.requestId)) {
      sendResponse({ accepted: false, error: 'That MPC print request is already active.' })
      return
    }
    void chrome.tabs.query({}).then(async tabs => {
      const candidates = tabs.filter(tab => tab.id !== undefined && MPC_SITE_ORIGINS.has(getOrigin(tab.url)))
      const target = candidates.find(tab => tab.active) ?? candidates[0] ?? await openMpcPopupTab()
      const targetTabId = target.id
      if (targetTabId === undefined) throw new Error('mpc_tab_missing_id')
      const outstanding = await pendingRequestStore.findForMpcTab(targetTabId)
      if (outstanding && outstanding.requestId !== message.requestId) {
        deliverToApp(appTabId, appOrigin, {
          channel: MPC_BRIDGE_MESSAGE,
          type: 'failed',
          requestId: message.requestId,
          error: 'An earlier MPC request is still active. Return to the MPC window to resume or cancel it before starting another print.',
        })
        return
      }
      if (outstanding && outstanding.requestId === message.requestId) {
        activatePendingRequest(outstanding)
        await focusMpcTab(target)
        await sendToMpcWhenReady(targetTabId, projectSettingsMessage(outstanding))
        return
      }
      await focusMpcTab(target)
      const pending = activatePendingRequest({
        requestId: message.requestId,
        appTabId,
        mpcTabId: targetTabId,
        appOrigin,
        expiresAt: Date.now() + BRIDGE_REQUEST_TTL_MS,
        phase: 'review',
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
        await sendToMpcWhenReady(targetTabId, projectSettingsMessage(pending))
      } catch {
        expireBridgeRequest(message.requestId, 'The helper could not safely save or restore this print request. Reopen the MPC print setup from Card Editor.')
      }
    }).catch(error => {
      debug('mpc_tab_resolution_failed', { error: safeDiagnosticError(error) })
      deliverToApp(appTabId, appOrigin, { channel: MPC_BRIDGE_MESSAGE, type: 'failed', requestId: message.requestId, error: 'Firefox could not open a supported MPC page. Check the MPC Project Helper site permissions and try again.' })
    })
    sendResponse({ accepted: true })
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
      if (message.result.type === 'failed' && pending.phase === 'uploading') {
        const uncertain = { ...pending, phase: 'uncertain' as const }
        await persistPendingRequest(uncertain)
        activatePendingRequest(uncertain)
      } else {
        pendingBridgeRequests.delete(message.requestId)
        clearTimeout(pending.timeout)
        await pendingRequestStore.delete(message.requestId)
      }
      deliverToApp(pending.appTabId, pending.appOrigin, { channel: MPC_BRIDGE_MESSAGE, ...message.result, type: message.result.type })
      sendResponse({ accepted: true })
    })().catch(error => {
      debug('project_result_persist_failed', { requestId: message.requestId, error: safeDiagnosticError(error) })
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
      expireBridgeRequest(requestId, 'The MPC tab was closed before project creation completed.')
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
