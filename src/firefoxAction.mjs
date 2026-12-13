function getOrigin(value) {
  try { return typeof value === 'string' ? new URL(value).origin : '' }
  catch { return '' }
}

function safeErrorMessage(error) {
  const message = String(error?.message ?? error ?? 'unknown error')
  return message.replace(/https?:\/\/[^\s)'"<>]+/gu, value => {
    try { return new URL(value).origin }
    catch { return '[url]' }
  }).slice(0, 240)
}

const localEditorHosts = new Map([
  ['http://127.0.0.1:4174', 'http://127.0.0.1/*'],
  ['http://localhost:4174', 'http://localhost/*'],
])

async function injectBridge(chromeApi, tabId) {
  const results = await chromeApi.scripting.executeScript({ target: { tabId }, files: ['src/bridgeContent.js'] })
  const injectionError = results?.find(result => result?.error)?.error
  if (injectionError) throw injectionError
  if (!results?.some(result => result?.frameId === 0)) throw new Error('No top-level frame was injected')
}

export function installFirefoxEditorAutoconnect({ chromeApi, allowedCardEditorUrl, debug }) {
  const editorHosts = new Map([
    ...localEditorHosts,
    ['https://makingmagic.ca', 'https://makingmagic.ca/*'],
    ['https://www.makingmagic.ca', 'https://www.makingmagic.ca/*'],
  ])
  const urls = [...editorHosts.values()]
  const reconnect = async tab => {
    const url = tab?.url
    const origin = getOrigin(url)
    const permission = editorHosts.get(origin)
    if (!permission || !allowedCardEditorUrl(url) || !Number.isInteger(tab?.id)) return
    try {
      if (await chromeApi.permissions.contains({ origins: [permission] })) await injectBridge(chromeApi, tab.id)
    } catch (error) {
      debug('editor_reconnect_failed', { tabId: tab.id, origin, error: safeErrorMessage(error) })
    }
  }
  const reconnectOpenEditors = matches => {
    void chromeApi.tabs.query({ url: matches, status: 'complete' }).then(tabs => Promise.all(tabs.map(reconnect)))
      .catch(error => debug('editor_reconnect_failed', { error: safeErrorMessage(error) }))
  }

  chromeApi.tabs.onUpdated.addListener((_tabId, change, tab) => {
    const local = localEditorHosts.has(getOrigin(tab.url))
    if (local ? change.status === 'complete' : change.url !== undefined) void reconnect(tab)
  }, { urls, properties: ['status', 'url'] })
  chromeApi.runtime.onStartup.addListener(() => reconnectOpenEditors(urls))
  // Firefox discards content-script contexts on update, including in open tabs.
  chromeApi.runtime.onInstalled.addListener(() => reconnectOpenEditors(urls))
  chromeApi.permissions.onAdded.addListener(({ origins = [] }) => {
    const granted = urls.filter(url => origins.includes(url))
    if (granted.length) reconnectOpenEditors(granted)
  })
}

export function createFirefoxActionClickHandler({ chromeApi, allowedCardEditorUrl, mpcSiteOrigins, debug }) {
  const feedback = async (tabId, badge, title) => {
    try {
      await Promise.all([
        chromeApi.action.setBadgeText({ tabId, text: badge }),
        chromeApi.action.setTitle({ tabId, title }),
      ])
    } catch (error) {
      debug('feedback_failed', { tabId, error: safeErrorMessage(error) })
    }
  }

  return async tab => {
    const tabId = Number.isInteger(tab?.id) ? tab.id : undefined
    const tabUrl = typeof tab?.url === 'string' ? tab.url : ''
    const origin = getOrigin(tabUrl)
    const allowlisted = allowedCardEditorUrl(tabUrl)
    debug('action_click_received', { tabId: tabId ?? null, origin: origin || null, allowlisted })
    if (tabId === undefined) return

    if (!tabUrl) {
      debug('action_click_rejected', { tabId, origin: null, reason: 'missing_url' })
      await feedback(tabId, '?', 'MakingMagic to MPC Project Helper 2.205.0: no tab URL; Firefox did not grant activeTab access')
      return
    }

    if (mpcSiteOrigins.has(origin)) {
      debug('mpc_toolbar_action', { tabId, origin, allowlisted: false })
      try {
        await chromeApi.tabs.sendMessage(tabId, { message: 'show' })
      } catch (error) {
        debug('mpc_toolbar_message_failed', { tabId, origin, error: safeErrorMessage(error) })
      }
      return
    }

    if (!allowlisted) {
      debug('action_click_rejected', { tabId, origin, reason: 'origin_not_allowlisted' })
      await feedback(tabId, '?', `MakingMagic to MPC Project Helper 2.205.0: unsupported page (${origin})`)
      return
    }

    try {
      const permission = localEditorHosts.get(origin) ?? (origin.startsWith('https:') ? `${origin}/*` : null)
      if (permission) {
        const granted = await chromeApi.permissions.request({ origins: [permission] })
        if (!granted) {
          debug('site_permission_denied', { tabId, origin })
          await feedback(tabId, '?', 'MakingMagic to MPC Project Helper 2.205.0: allow access to this MakingMagic editor, then retry')
          return
        }
        debug('site_permission_granted', { tabId, origin })
      }
      await injectBridge(chromeApi, tabId)
      debug('execute_script_resolved', { tabId, origin, injected: true })
      await feedback(tabId, '', 'MakingMagic to MPC Project Helper 2.205.0: bridge injected; waiting for Card Editor')
    } catch (error) {
      debug('execute_script_rejected', { tabId, origin, injected: false, error: safeErrorMessage(error) })
      await feedback(tabId, '!', 'MakingMagic to MPC Project Helper 2.205.0: could not inject into this Card Editor tab')
    }
  }
}
