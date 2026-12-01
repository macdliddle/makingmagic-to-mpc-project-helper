import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { CARD_EDITOR_ORIGINS, MPC_BRIDGE_MESSAGE, MPC_SITE_ORIGINS, decodePngDataUrl, isAllowedCardEditorUrl, isCardEditorBridgeProbe, isCardEditorPrintRequest, isProjectResult } from '../src/bridgeProtocol.mjs'
import { createFirefoxManifest } from '../src/firefoxManifest.mjs'

const png = 'data:image/png;base64,AA=='
const request = { channel: MPC_BRIDGE_MESSAGE, type: 'print-request', requestId: '8aa6e6d0-780d-4f4d-8f9d-4a4ca1c62015', name: 'Test Card', count: 1, frontDataUrl: png }

test('Firefox injects only after a toolbar click and has no persistent Card Editor permission path', async () => {
  const background = await readFile(new URL('../src/background.ts', import.meta.url), 'utf8')
  const firefoxBranch = background.split('} else {', 1)[1]?.split('\n}\n\nif (!__FIREFOX__)', 1)[0] ?? ''
  assert.doesNotMatch(background, /chrome\.permissions\.(?:request|contains)/u)
  assert.match(background, /chrome\.action\.onClicked\.addListener/u)
  assert.match(background, /isAllowedCardEditorUrl\(clickedUrl\)/u)
  assert.match(background, /chrome\.scripting\.executeScript/u)
  assert.match(background, /chrome\.action\.enable\(\)/u)
  assert.doesNotMatch(firefoxBranch, /chrome\.action\.disable\(/u)
  assert.doesNotMatch(firefoxBranch, /tabs\.onUpdated\.addListener/u)
  assert.doesNotMatch(background, /injectBridgeIfAllowed/u)
  assert.match(background, /MPC_SITE_ORIGINS\.has\(origin\)[\s\S]*?sendMessage\(tab\.id, \{ message: 'show' \}\)/u)
})

test('injected page bridge is idempotent and announces only a fixed trigger message', async () => {
  const bridge = await readFile(new URL('../src/bridgeContent.ts', import.meta.url), 'utf8')
  assert.match(bridge, /if \(!isolatedWindow\[bridgeInstallMarker\]\)/u)
  assert.match(bridge, /event\.source !== window \|\| event\.origin !== appOrigin/u)
  assert.match(bridge, /type: 'bridge-injected'/u)
})

test('bridge probe accepts only the expected channel and a UUID', () => {
  assert.equal(isCardEditorBridgeProbe({ channel: MPC_BRIDGE_MESSAGE, type: 'bridge-probe', requestId: request.requestId }), true)
  assert.equal(isCardEditorBridgeProbe({ channel: MPC_BRIDGE_MESSAGE, type: 'bridge-probe', requestId: 'invalid' }), false)
  assert.equal(isCardEditorBridgeProbe({ channel: 'other', type: 'bridge-probe', requestId: request.requestId }), false)
})

test('only exact authorized Card Editor origins are enabled for the bridge', () => {
  assert.equal(CARD_EDITOR_ORIGINS.has('http://127.0.0.1:4174'), true)
  assert.equal(CARD_EDITOR_ORIGINS.has('https://makingmagic.ca'), true)
  assert.equal(CARD_EDITOR_ORIGINS.has('https://evil.example'), false)
  assert.equal(CARD_EDITOR_ORIGINS.has('https://makingmagic.ca.evil.example'), false)
  assert.equal(isAllowedCardEditorUrl('http://127.0.0.1:4174/path'), true)
  assert.equal(isAllowedCardEditorUrl('http://127.0.0.1:4174.evil.com'), false)
  assert.equal(isAllowedCardEditorUrl('http://127.0.0.1:4175'), false)
  assert.equal(isAllowedCardEditorUrl('http://localhost:4174'), true)
  assert.equal(isAllowedCardEditorUrl('not a url'), false)
})

test('Card Editor bridge listener is injected at document_start and the MPC UI remains separate', async () => {
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'))
  const bridgeScript = manifest.content_scripts.find(script => script.js.includes('src/bridgeContent.ts'))
  const mpcUiScript = manifest.content_scripts.find(script => script.js.includes('src/content.tsx'))

  assert.equal(bridgeScript.run_at, 'document_start')
  assert.deepEqual(bridgeScript.matches, [
    'http://127.0.0.1:4174/*',
    'http://localhost:4174/*',
    'http://127.0.0.1:5173/*',
    'http://localhost:5173/*',
    'https://makingmagic.ca/*',
    'https://www.makingmagic.ca/*',
  ])
  assert.equal(mpcUiScript.run_at, undefined)
  assert.equal(mpcUiScript.matches.some(match => match.includes('makingmagic.ca')), false)
})

test('Firefox uses activeTab for user-initiated bridge injection and keeps MPC host access', async () => {
  const sourceManifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'))
  const manifest = createFirefoxManifest(sourceManifest)
  const bridgeScript = manifest.content_scripts.find(script => script.js.includes('src/bridgeContent.ts'))
  const mpcScript = manifest.content_scripts.find(script => script.js.includes('src/content.tsx'))

  assert.equal(bridgeScript, undefined)
  assert.ok(mpcScript)
  assert.ok(manifest.permissions.includes('scripting'))
  assert.ok(manifest.permissions.includes('activeTab'))
  assert.equal(Object.hasOwn(manifest, 'optional_host_permissions'), false)
  assert.ok(manifest.host_permissions.includes('https://www.makeplayingcards.com/'))
  assert.ok(manifest.host_permissions.every(permission => !permission.includes('127.0.0.1') && !permission.includes('localhost') && !permission.includes('makingmagic.ca')))
  assert.ok(sourceManifest.host_permissions.includes('https://www.makeplayingcards.com/'))
  assert.ok(sourceManifest.host_permissions.includes('http://127.0.0.1:4174/'))

  const transformed = createFirefoxManifest({
    ...sourceManifest,
    content_scripts: sourceManifest.content_scripts.map(script => ({
      ...script,
      js: script.js.map(file => file.replace(/\.tsx?$/u, '.js')),
    })),
  })
  assert.equal(transformed.content_scripts.some(script => script.js.includes('src/bridgeContent.js')), false)
  assert.ok(transformed.permissions.includes('activeTab'))
  assert.equal(Object.hasOwn(transformed, 'optional_host_permissions'), false)
})

test('MPC print requests require a UUID, one card and bounded PNG data URLs', () => {
  assert.equal(isCardEditorPrintRequest(request), true)
  assert.equal(isCardEditorPrintRequest({ ...request, count: 501 }), false)
  assert.equal(isCardEditorPrintRequest({ ...request, count: 2 }), true)
  assert.equal(isCardEditorPrintRequest({ ...request, frontDataUrl: 'https://evil.example/image.png' }), false)
  assert.equal(isCardEditorPrintRequest({ ...request, requestId: 'bad' }), false)
  assert.equal(isCardEditorPrintRequest({ ...request, backDataUrl: 'data:text/html;base64,AA==' }), false)
})

test('MPC print requests support multiple distinct cards with individual backs and quantities', () => {
  const multi = { channel: MPC_BRIDGE_MESSAGE, type: 'print-request', requestId: request.requestId, name: 'Deck', cards: [
    { name: 'Alpha', count: 2, frontDataUrl: png },
    { name: 'Beta', count: 1, frontDataUrl: png, backDataUrl: png },
  ] }
  assert.equal(isCardEditorPrintRequest(multi), true)
  assert.equal(isCardEditorPrintRequest({ ...multi, cards: [] }), false)
  assert.equal(isCardEditorPrintRequest({ ...multi, cards: [{ ...multi.cards[0], count: 0 }] }), false)
  assert.equal(isCardEditorPrintRequest({ ...multi, cards: [{ ...multi.cards[0], frontDataUrl: 'data:text/html;base64,AA==' }] }), false)
})

test('PNG decoding preserves the transferred bytes exactly and rejects malformed data', () => {
  assert.deepEqual([...decodePngDataUrl('data:image/png;base64,AAEC/w==')], [0, 1, 2, 255])
  assert.throws(() => decodePngDataUrl('data:image/png;base64,not bytes!'), /Invalid PNG data URL/)
})

test('project results allow only HTTPS links on configured MPC origins', () => {
  assert.equal(isProjectResult({ channel: MPC_BRIDGE_MESSAGE, type: 'complete', requestId: request.requestId, urls: ['https://www.makeplayingcards.com/project/123'] }), true)
  assert.equal(isProjectResult({ channel: MPC_BRIDGE_MESSAGE, type: 'complete', requestId: request.requestId, urls: ['https://evil.example/'] }), false)
  assert.equal(MPC_SITE_ORIGINS.has('https://www.printerstudio.com'), true)
  assert.equal(isProjectResult({ channel: MPC_BRIDGE_MESSAGE, type: 'failed', requestId: request.requestId, error: 'Safe diagnostic' }), true)
})
