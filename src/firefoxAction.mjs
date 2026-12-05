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
      await feedback(tabId, '?', 'MakingMagic to MPC Project Helper 2.203.0: no tab URL; Firefox did not grant activeTab access')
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
      await feedback(tabId, '?', `MakingMagic to MPC Project Helper 2.203.0: unsupported page (${origin})`)
      return
    }

    try {
      // Persistent production host access is optional. Ask only after the user
      // deliberately clicks the helper while on an allowlisted MakingMagic
      // editor page. Local development uses the activeTab grant instead.
      if (origin === 'https://makingmagic.ca' || origin === 'https://www.makingmagic.ca') {
        const granted = await chromeApi.permissions.request({ origins: [`${origin}/*`] })
        if (!granted) {
          debug('site_permission_denied', { tabId, origin })
          await feedback(tabId, '?', 'MakingMagic to MPC Project Helper 2.203.0: allow access to this MakingMagic editor, then retry')
          return
        }
        debug('site_permission_granted', { tabId, origin })
      }
      const results = await chromeApi.scripting.executeScript({ target: { tabId }, files: ['src/bridgeContent.js'] })
      const injectionError = results?.find(result => result?.error)?.error
      if (injectionError) throw injectionError
      if (!results?.some(result => result?.frameId === 0)) throw new Error('No top-level frame was injected')
      debug('execute_script_resolved', { tabId, origin, injected: true })
      await feedback(tabId, '', 'MakingMagic to MPC Project Helper 2.203.0: bridge injected; waiting for Card Editor')
    } catch (error) {
      debug('execute_script_rejected', { tabId, origin, injected: false, error: safeErrorMessage(error) })
      await feedback(tabId, '!', 'MakingMagic to MPC Project Helper 2.203.0: could not inject into this Card Editor tab')
    }
  }
}
