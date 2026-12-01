export {}

import { CARD_EDITOR_ORIGINS, isAllowedCardEditorUrl, isCardEditorPrintRequest, isProjectResult, MPC_BRIDGE_MESSAGE, MPC_SITE_ORIGINS } from './bridgeProtocol.mjs'
import { createFirefoxActionClickHandler } from './firefoxAction.mjs'

const matches = chrome.runtime.getManifest().content_scripts?.flatMap(script => script.matches ?? []) ?? []
const pendingBridgeRequests = new Map<string, { appTabId: number; mpcTabId: number; appOrigin: string; timeout: ReturnType<typeof setTimeout> }>()
const BRIDGE_REQUEST_TTL_MS = 20 * 60 * 1000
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
    return chrome.tabs.sendMessage(appTabId, message, { frameId: 0 })
  }).catch(() => undefined)
}

function expireBridgeRequest(requestId: string, error: string) {
  const pending = pendingBridgeRequests.get(requestId)
  if (!pending) return
  pendingBridgeRequests.delete(requestId)
  clearTimeout(pending.timeout)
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
      const target = candidates.find(tab => tab.active) ?? candidates[0]
      if (!target?.id) {
        deliverToApp(appTabId, appOrigin, { channel: MPC_BRIDGE_MESSAGE, type: 'failed', requestId: message.requestId, error: 'Open a supported MPC page in Firefox and sign in before continuing.' })
        return
      }
      const timeout = setTimeout(() => expireBridgeRequest(message.requestId, 'MPC project creation timed out. Check the MPC tab and retry.'), BRIDGE_REQUEST_TTL_MS)
      pendingBridgeRequests.set(message.requestId, { appTabId, mpcTabId: target.id, appOrigin, timeout })
      try {
        await chrome.tabs.sendMessage(target.id, {
          channel: MPC_BRIDGE_MESSAGE,
          type: 'open-project-settings',
          requestId: message.requestId,
          returnToTabId: appTabId,
          name: message.name,
          count: message.count,
          frontDataUrl: message.frontDataUrl,
          backDataUrl: message.backDataUrl,
          cards: message.cards,
        })
      } catch {
        expireBridgeRequest(message.requestId, 'The MPC helper is not ready in the open MPC tab. Reload that tab and retry.')
      }
    }).catch(() => {
      deliverToApp(appTabId, appOrigin, { channel: MPC_BRIDGE_MESSAGE, type: 'failed', requestId: message.requestId, error: 'Firefox could not locate an open MPC tab.' })
    })
    sendResponse({ accepted: true })
    return true
  }

  if (message.type === 'mpc-project-result') {
    const senderOrigin = getOrigin(sender.url)
    const pending = pendingBridgeRequests.get(message.requestId)
    if (!pending || !sender.tab?.id || pending.mpcTabId !== sender.tab.id || !MPC_SITE_ORIGINS.has(senderOrigin) || !isProjectResult(message.result)) {
      sendResponse({ accepted: false })
      return
    }
    pendingBridgeRequests.delete(message.requestId)
    clearTimeout(pending.timeout)
    deliverToApp(pending.appTabId, pending.appOrigin, { channel: MPC_BRIDGE_MESSAGE, ...message.result, type: message.result.type })
    sendResponse({ accepted: true })
  }
})

chrome.tabs.onRemoved.addListener(tabId => {
  for (const [requestId, pending] of pendingBridgeRequests) {
    if (pending.appTabId === tabId) {
      clearTimeout(pending.timeout)
      pendingBridgeRequests.delete(requestId)
    } else if (pending.mpcTabId === tabId) {
      expireBridgeRequest(requestId, 'The MPC tab was closed before project creation completed.')
    }
  }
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
