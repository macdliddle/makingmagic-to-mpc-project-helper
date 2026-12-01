import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { CARD_EDITOR_ORIGINS, MPC_BRIDGE_MESSAGE, MPC_SITE_ORIGINS, decodePngDataUrl, isCardEditorBridgeProbe, isCardEditorPrintRequest, isProjectResult } from '../src/bridgeProtocol.mjs'

const png = 'data:image/png;base64,AA=='
const request = { channel: MPC_BRIDGE_MESSAGE, type: 'print-request', requestId: '8aa6e6d0-780d-4f4d-8f9d-4a4ca1c62015', name: 'Test Card', count: 1, frontDataUrl: png }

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
