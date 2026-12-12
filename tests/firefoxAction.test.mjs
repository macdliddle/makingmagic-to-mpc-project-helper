import test from 'node:test'
import assert from 'node:assert/strict'
import { createFirefoxActionClickHandler, installFirefoxLocalEditorAutoconnect } from '../src/firefoxAction.mjs'
import { CARD_EDITOR_ORIGINS, isAllowedCardEditorUrl, MPC_SITE_ORIGINS } from '../src/bridgeProtocol.mjs'

function fixture({ injectionResults = [{ frameId: 0 }], injectionError } = {}) {
  const calls = { injections: [], messages: [], badges: [], titles: [], logs: [], permissionRequests: [] }
  const chromeApi = {
    action: {
      setBadgeText: async options => calls.badges.push(options),
      setTitle: async options => calls.titles.push(options),
    },
    tabs: { sendMessage: async (...args) => calls.messages.push(args) },
    permissions: { request: async options => { calls.permissionRequests.push(options); return true } },
    scripting: {
      executeScript: async options => {
        calls.injections.push(options)
        if (injectionError) throw injectionError
        return injectionResults
      },
    },
  }
  const click = createFirefoxActionClickHandler({
    chromeApi,
    allowedCardEditorUrl: isAllowedCardEditorUrl,
    mpcSiteOrigins: MPC_SITE_ORIGINS,
    debug: (...args) => calls.logs.push(args),
  })
  return { calls, click, chromeApi }
}

test('MPC page click preserves the existing show-message behavior without injecting', async () => {
  const { calls, click } = fixture()
  await click({ id: 41, url: 'https://www.makeplayingcards.com/project/abc' })
  assert.deepEqual(calls.messages, [[41, { message: 'show' }]])
  assert.deepEqual(calls.injections, [])
})

test('allowlisted Card Editor click injects only the bridge and reports waiting, not connected', async () => {
  const { calls, click } = fixture()
  await click({ id: 42, url: 'http://127.0.0.1:4174/' })
  assert.deepEqual(calls.permissionRequests, [{ origins: ['http://127.0.0.1/*'] }])
  assert.deepEqual(calls.injections, [{ target: { tabId: 42 }, files: ['src/bridgeContent.js'] }])
  assert.equal(calls.titles.at(-1).title, 'MakingMagic to MPC Project Helper 2.204.0: bridge injected; waiting for Card Editor')
  assert.equal(calls.badges.at(-1).text, '')
  assert.equal(calls.logs.some(([event]) => event === 'execute_script_resolved'), true)
})

test('production editor toolbar click asks for only that editor origin before injection', async () => {
  const { calls, click } = fixture()
  await click({ id: 49, url: 'https://www.makingmagic.ca/tools/card-editor/print-with-mpc' })
  assert.deepEqual(calls.permissionRequests, [{ origins: ['https://www.makingmagic.ca/*'] }])
  assert.deepEqual(calls.injections, [{ target: { tabId: 49 }, files: ['src/bridgeContent.js'] }])
})

test('production editor permission denial does not inject', async () => {
  const denied = fixture()
  // Replace the permission API on this test instance to simulate a user denial.
  denied.chromeApi.permissions.request = async options => { denied.calls.permissionRequests.push(options); return false }
  await denied.click({ id: 50, url: 'https://makingmagic.ca/tools/card-editor' })
  assert.deepEqual(denied.calls.injections, [])
  assert.match(denied.calls.titles.at(-1).title, /allow access/u)
})

test('loopback denial does not inject or request a different hostname', async () => {
  const denied = fixture()
  denied.chromeApi.permissions.request = async options => { denied.calls.permissionRequests.push(options); return false }
  await denied.click({ id: 51, url: 'http://localhost:4174/' })
  assert.deepEqual(denied.calls.permissionRequests, [{ origins: ['http://localhost/*'] }])
  assert.deepEqual(denied.calls.injections, [])
})

test('automatic reconnect checks an exact desktop origin and an existing host grant', async () => {
  const { calls, chromeApi } = fixture()
  let onUpdated
  let granted = false
  chromeApi.tabs.onUpdated = { addListener: listener => { onUpdated = listener } }
  chromeApi.runtime = { onStartup: { addListener() {} } }
  chromeApi.permissions.contains = async request => {
    assert.deepEqual(request, { origins: ['http://127.0.0.1/*'] })
    return granted
  }
  installFirefoxLocalEditorAutoconnect({ chromeApi, debug: () => {} })
  const fire = url => onUpdated(55, { status: 'complete' }, { id: 55, url })
  fire('http://127.0.0.1:4174/')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls.injections, [])
  granted = true
  fire('http://127.0.0.1:5173/')
  fire('http://127.0.0.1:4174/sync-to-site')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls.injections, [{ target: { tabId: 55 }, files: ['src/bridgeContent.js'] }])
  assert.deepEqual(calls.permissionRequests, [])
})

test('disallowed and missing URLs show distinct feedback and never inject', async () => {
  const { calls, click } = fixture()
  await click({ id: 43, url: 'http://127.0.0.1:4175/' })
  await click({ id: 44 })
  assert.deepEqual(calls.injections, [])
  assert.deepEqual(calls.badges.map(item => item.text), ['?', '?'])
  assert.match(calls.titles[0].title, /unsupported page \(http:\/\/127\.0\.0\.1:4175\)/u)
  assert.match(calls.titles[1].title, /no tab URL/u)
})

test('non-allowlisted lookalike hosts and local ports are not injected', async () => {
  const { calls, click } = fixture()
  await click({ id: 45, url: 'http://127.0.0.1:4174.evil.com/' })
  await click({ id: 46, url: 'https://makingmagic.ca.evil.com/' })
  assert.equal(calls.injections.length, 0)
  assert.equal(CARD_EDITOR_ORIGINS.has('http://localhost:4174'), true)
})

test('executeScript rejection reports injection failure without claiming connection', async () => {
  const { calls, click } = fixture({ injectionError: new Error('missing permission for https://makingmagic.ca/path?secret=value') })
  await click({ id: 47, url: 'http://localhost:4174/' })
  assert.equal(calls.badges.at(-1).text, '!')
  assert.match(calls.titles.at(-1).title, /could not inject/u)
  const errorLog = calls.logs.find(([event]) => event === 'execute_script_rejected')
  assert.equal(JSON.stringify(errorLog).includes('secret=value'), false)
})

test('resolved injection result errors are treated as failures', async () => {
  const { calls, click } = fixture({ injectionResults: [{ frameId: 0, error: new Error('script parse failed') }] })
  await click({ id: 48, url: 'http://localhost:4174/' })
  assert.equal(calls.badges.at(-1).text, '!')
  assert.match(calls.titles.at(-1).title, /could not inject/u)
})
