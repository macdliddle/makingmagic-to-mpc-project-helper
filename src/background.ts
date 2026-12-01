export {}

import { CARD_EDITOR_ORIGINS, isAllowedCardEditorUrl, isCardEditorPrintRequest, isProjectResult, MPC_BRIDGE_MESSAGE, MPC_SITE_ORIGINS } from './bridgeProtocol.mjs'

const matches = chrome.runtime.getManifest().content_scripts?.flatMap(script => script.matches ?? []) ?? []
const pendingBridgeRequests = new Map<string, { appTabId: number; mpcTabId: number; appOrigin: string; timeout: ReturnType<typeof setTimeout> }>()
const BRIDGE_REQUEST_TTL_MS = 20 * 60 * 1000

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
  // Firefox MV3 uses an event page and has no declarativeContent API.
  const allowedOrigins = new Set([...MPC_SITE_ORIGINS, ...CARD_EDITOR_ORIGINS])
  const updateAction = (tab: chrome.tabs.Tab) => {
    if (tab.id === undefined) return
    let allowed = false
    try {
      allowed = tab.url !== undefined && allowedOrigins.has(new URL(tab.url).origin)
    } catch {
      // Tabs such as about:blank have no supported site origin.
    }
    if (allowed) chrome.action.enable(tab.id)
    else chrome.action.disable(tab.id)
  }
  chrome.action.disable()
  chrome.tabs.query({}, tabs => tabs.forEach(updateAction))
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    updateAction(tab)
  })
  chrome.tabs.onActivated.addListener(({ tabId }) => {
    chrome.tabs.get(tabId, tab => {
      if (tab) {
        updateAction(tab)
      }
    })
  })

  // activeTab grants temporary access for this tab only during the click.
  // Navigation/reload ends that grant, so the user clicks again to reconnect.
  chrome.action.onClicked.addListener(tab => {
    if (tab.id === undefined) return
    const clickedUrl = tab.url
    const origin = getOrigin(clickedUrl)
    if (MPC_SITE_ORIGINS.has(origin)) {
      void chrome.tabs.sendMessage(tab.id, { message: 'show' })
      return
    }
    if (!isAllowedCardEditorUrl(clickedUrl)) return
    void chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['src/bridgeContent.js'] }).then(async () => {
      await chrome.action.setBadgeText({ tabId: tab.id, text: '' })
      await chrome.action.setTitle({ tabId: tab.id, title: 'MPC Project Helper: connected to this Card Editor tab until it navigates or closes' })
    }).catch(async () => {
      await chrome.action.setBadgeText({ tabId: tab.id, text: '!' })
      await chrome.action.setTitle({ tabId: tab.id, title: 'MPC Project Helper: could not connect to this tab' })
    })
  })
}

if (!__FIREFOX__) {
  chrome.action.onClicked.addListener(tab => {
    if (tab.id === undefined) return
    chrome.tabs.sendMessage(tab.id, { message: 'show' })
  })
}
