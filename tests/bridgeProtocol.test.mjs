import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { CARD_EDITOR_ORIGINS, MPC_BRIDGE_MESSAGE, MPC_SITE_ORIGINS, decodePngDataUrl, isAllowedCardEditorUrl, isCardEditorBridgeProbe, isCardEditorPrintRequest, isProjectResult } from '../src/bridgeProtocol.mjs'
import { createFirefoxManifest } from '../src/firefoxManifest.mjs'
import { installCardEditorBridge } from '../src/bridgeContentRuntime.mjs'
import { normalizeMpcHomepageBanners } from '../src/mpcBannerData.mjs'

const png = 'data:image/png;base64,AA=='
const request = { channel: MPC_BRIDGE_MESSAGE, type: 'print-request', requestId: '8aa6e6d0-780d-4f4d-8f9d-4a4ca1c62015', name: 'Test Card', count: 1, frontDataUrl: png }

test('Firefox retains the toolbar fallback with origin-checked permission requests', async () => {
  const background = await readFile(new URL('../src/background.ts', import.meta.url), 'utf8')
  const actionHandler = await readFile(new URL('../src/firefoxAction.mjs', import.meta.url), 'utf8')
  const firefoxBranch = background.split('} else {', 1)[1]?.split('\n}\n\nif (!__FIREFOX__)', 1)[0] ?? ''
  assert.doesNotMatch(background, /chrome\.permissions\.(?:request|contains)/u)
  assert.match(background, /chrome\.action\.onClicked\.addListener/u)
  assert.match(background, /allowedCardEditorUrl: isAllowedCardEditorUrl/u)
  assert.match(actionHandler, /chromeApi\.scripting\.executeScript/u)
  assert.match(actionHandler, /chromeApi\.permissions\.request/u)
  assert.match(actionHandler, /localEditorHosts\.get\(origin\)/u)
  assert.match(background, /chrome\.action\.enable\(\)/u)
  assert.doesNotMatch(firefoxBranch, /chrome\.action\.disable\(/u)
  assert.doesNotMatch(firefoxBranch, /tabs\.onUpdated\.addListener/u)
  assert.doesNotMatch(background, /injectBridgeIfAllowed/u)
  assert.match(background, /health_check_received/u)
  assert.match(background, /const DEBUG = import\.meta\.env\.DEV/u)
  assert.ok(background.indexOf('chrome.action.onClicked.addListener(tab => { void handleFirefoxActionClick(tab) })') < background.indexOf('chrome.action.enable()'))
})

test('external Card Editor handoff focuses the MPC tab and returns focus to Card Editor on result', async () => {
  const background = await readFile(new URL('../src/background.ts', import.meta.url), 'utf8')
  assert.match(background, /chrome\.windows\.update\(tab\.windowId, \{ focused: true \}\)/u)
  assert.match(background, /chrome\.tabs\.update\(tab\.id!, \{ active: true \}\)/u)
  assert.ok(background.indexOf('await focusMpcTab(target)') < background.indexOf('await persistPendingRequest(pending)'))
  assert.match(background, /mpc_tab_focused/u)
  assert.match(background, /mpc_tab_focus_failed/u)
})

test('external handoff opens a focused MPC popup when no supported MPC tab exists', async () => {
  const background = await readFile(new URL('../src/background.ts', import.meta.url), 'utf8')
  assert.match(background, /const MPC_ENTRY_URL = 'https:\/\/www\.makeplayingcards\.com\/'/u)
  assert.match(background, /chrome\.windows\.create\(\{[\s\S]*?type: 'popup',[\s\S]*?focused: true/u)
  assert.match(background, /candidates\.find\(tab => tab\.active\) \?\? candidates\[0\] \?\? await openMpcPopupTab\(\)/u)
  assert.match(background, /sendToMpcWhenReady\(targetTabId/u)
})

test('approved requests survive an MPC page reload without automatically repeating a submission', async () => {
  const background = await readFile(new URL('../src/background.ts', import.meta.url), 'utf8')
  const app = await readFile(new URL('../src/components/App.tsx', import.meta.url), 'utf8')
  const settings = await readFile(new URL('../src/components/ImageSettingsModal.tsx', import.meta.url), 'utf8')
  assert.match(background, /createPendingMpcRequestStore/u)
  assert.match(background, /message\.type === 'mpc-helper-ready'/u)
  assert.match(background, /pending_request_restored_after_mpc_reload/u)
  assert.match(background, /phase: 'uncertain'/u)
  assert.match(app, /type: 'mpc-helper-ready'/u)
  assert.match(settings, /MPC page refreshed while the previous submission was in progress/u)
  assert.match(settings, /resumeUncertain && !retryAcknowledged/u)
  assert.match(settings, /initialSettings\?\.cardStock/u)
})

test('injected page bridge is idempotent and announces only a fixed trigger message', async () => {
  const pageListeners = new Set()
  const runtimeListeners = []
  const posted = []
  const healthChecks = []
  const diagnostics = []
  const appOrigin = 'http://127.0.0.1:4174'
  const windowRef = {
    location: { origin: appOrigin },
    addEventListener: (_type, listener) => pageListeners.add(listener),
    postMessage: (data, targetOrigin) => { posted.push({ data, targetOrigin }) },
  }
  const runtime = {
    onMessage: { addListener: listener => runtimeListeners.push(listener) },
    sendMessage: async message => {
      healthChecks.push(message)
      if (healthChecks.length === 3) throw new Error('Raw runtime error must stay out of diagnostics')
      return { ready: true, extensionVersion: '2.1.8', bridgeProtocolVersion: 1 }
    },
  }

  const options = { windowRef, runtime, onDiagnostic: (...args) => diagnostics.push(args) }
  installCardEditorBridge(options)
  installCardEditorBridge(options)
  assert.equal(pageListeners.size, 1)
  assert.equal(runtimeListeners.length, 1)
  assert.deepEqual(posted.map(item => item.data.type), ['bridge-injected', 'bridge-injected'])
  assert.ok(posted.every(item => item.targetOrigin === appOrigin && Object.keys(item.data).sort().join(',') === 'channel,type'))

  const pageListener = [...pageListeners][0]
  const requestId = '8aa6e6d0-780d-4f4d-8f9d-4a4ca1c62015'
  const pageProbe = { source: windowRef, origin: appOrigin, data: { channel: MPC_BRIDGE_MESSAGE, type: 'bridge-probe', requestId } }
  pageListener(pageProbe)
  pageListener(pageProbe)
  pageListener(pageProbe)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(healthChecks.length, 3)
  assert.ok(healthChecks.every(message => message.type === 'bridge-health-check' && message.requestId === requestId))
  assert.equal(posted.filter(item => item.data.type === 'bridge-ready').length, 2)
  assert.equal(posted.at(-1).data.type, 'bridge-unavailable')
  assert.deepEqual(diagnostics, [
    ['content_script_started'], ['bridge_injected_announced'], ['bridge_injected_announced'],
    ['page_probe_received'], ['page_probe_received'], ['page_probe_received'],
    ['background_ready'], ['background_ready'], ['background_unavailable'],
  ])
})

test('bridge does not install or announce on a non-editor loopback port', () => {
  const windowRef = {
    location: { origin: 'http://127.0.0.1:4175' },
    addEventListener: () => assert.fail('Unexpected page listener'),
    postMessage: () => assert.fail('Unexpected bridge message'),
  }
  const runtime = { onMessage: { addListener: () => assert.fail('Unexpected runtime listener') } }
  const onDiagnostic = () => assert.fail('Unexpected bridge diagnostic')
  installCardEditorBridge({ windowRef, runtime, onDiagnostic })
  installCardEditorBridge({ windowRef, runtime, onDiagnostic, appOrigin: 'http://127.0.0.1:4174' })
})

test('production bridge does not install on other MakingMagic routes', () => {
  const windowRef = {
    location: { origin: 'https://www.makingmagic.ca', href: 'https://www.makingmagic.ca/account/profile' },
    addEventListener: () => assert.fail('Unexpected page listener'),
    postMessage: () => assert.fail('Unexpected bridge message'),
  }
  const runtime = { onMessage: { addListener: () => assert.fail('Unexpected runtime listener') } }
  installCardEditorBridge({ windowRef, runtime })
})

test('hosted bridge stops forwarding when the current page leaves the editor route', async () => {
  const origin = 'https://makingmagic.ca'
  const editorUrl = `${origin}/tools/card-editor`
  const calls = []
  const posted = []
  let receiveFromPage
  let receiveFromBackground
  let finishProbe
  const windowRef = {
    location: { origin, href: editorUrl },
    addEventListener: (_type, listener) => { receiveFromPage = listener },
    postMessage: message => posted.push(message.type),
  }
  const runtime = {
    onMessage: { addListener: listener => { receiveFromBackground = listener } },
    sendMessage: message => {
      calls.push(message.type)
      return new Promise(resolve => { finishProbe = resolve })
    },
  }
  installCardEditorBridge({ windowRef, runtime })
  const probe = {
    source: windowRef, origin,
    data: { channel: MPC_BRIDGE_MESSAGE, type: 'bridge-probe', requestId: request.requestId },
  }
  receiveFromPage(probe)
  windowRef.location.href = `${origin}/contact`
  receiveFromPage(probe)
  receiveFromBackground({ channel: MPC_BRIDGE_MESSAGE, type: 'complete' })
  finishProbe({ ready: true, extensionVersion: '2.205.0', bridgeProtocolVersion: 1 })
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls, ['bridge-health-check'])
  assert.deepEqual(posted, ['bridge-injected'])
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
  assert.equal(isAllowedCardEditorUrl('http://localhost:4175'), false)
  assert.equal(isAllowedCardEditorUrl('https://makingmagic.ca.evil.com'), false)
  assert.equal(isAllowedCardEditorUrl('https://makingmagic.ca/'), false)
  assert.equal(isAllowedCardEditorUrl('https://www.makingmagic.ca/tools/card-editor'), true)
  assert.equal(isAllowedCardEditorUrl('https://www.makingmagic.ca/tools/card-editor/create/abc'), true)
  assert.equal(isAllowedCardEditorUrl('https://makingmagic.ca/tools/card-editorial'), false)
  assert.equal(isAllowedCardEditorUrl(''), false)
  assert.equal(isAllowedCardEditorUrl(undefined), false)
  assert.equal(isAllowedCardEditorUrl('not a url'), false)
})

test('Card Editor bridge listener is injected at document_start and the MPC UI remains separate', async () => {
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'))
  const bridgeScript = manifest.content_scripts.find(script => script.js.includes('src/bridgeContent.ts'))
  const mpcUiScript = manifest.content_scripts.find(script => script.js.includes('src/content.tsx'))
  const mpcLoadingScript = manifest.content_scripts.find(script => script.js.includes('src/mpcLoadingOverlay.ts'))

  assert.equal(bridgeScript.run_at, 'document_start')
  assert.equal(mpcLoadingScript.run_at, 'document_start')
  assert.deepEqual(mpcLoadingScript.matches, mpcUiScript.matches)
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

test('MPC page shows an early loading overlay and the project settings keep confirmation beside card counts', async () => {
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'))
  const background = await readFile(new URL('../src/background.ts', import.meta.url), 'utf8')
  const overlay = await readFile(new URL('../src/mpcLoadingOverlay.ts', import.meta.url), 'utf8')
  const settings = await readFile(new URL('../src/components/ImageSettingsModal.tsx', import.meta.url), 'utf8')
  const styles = await readFile(new URL('../src/components/App.css', import.meta.url), 'utf8')
  const progress = await readFile(new URL('../src/components/ProgressModal.tsx', import.meta.url), 'utf8')
  const toolbar = await readFile(new URL('../src/components/ImageTabToolbar.tsx', import.meta.url), 'utf8')
  const earlyScript = manifest.content_scripts.find(script => script.js.includes('src/mpcLoadingOverlay.ts'))

  assert.equal(earlyScript.run_at, 'document_start')
  assert.match(background, /type: 'show-project-loading'/u)
  assert.match(background, /message\.type === 'mpc-page-loading-ready'/u)
  assert.match(overlay, /Opening MPC and preparing your selected cards/u)
  assert.doesNotMatch(overlay, /innerHTML/u)
  assert.match(overlay, /shadow\.append\(stylesheet, notice\)/u)
  assert.match(overlay, /mpc-page-loading-ready/u)
  assert.match(settings, /mpc-settings-summary/u)
  assert.match(settings, /Selected cards/u)
  assert.match(settings, /Physical cards/u)
  assert.doesNotMatch(settings, /<Modal\.Footer/u)
  assert.match(settings, /mpc-settings-control--valid/u)
  assert.match(styles, /\.mpc-settings-field--recommended \.form-select/u)
  assert.match(styles, /grid-template-columns:repeat\(3,max-content\)/u)
  assert.match(styles, /text-align-last:center/u)
  assert.match(progress, /<MpcHomepageBanner \/>/u)
  assert.match(progress, /currentFileName/u)
  assert.match(toolbar, /currentFileName=\{cardSide\.file\.name\}/u)
})

test('homepage banner adapter exposes only bounded, safe public banner fields', () => {
  const result = normalizeMpcHomepageBanners({
    pushedBanner: [
      { name: 'Featured slot', title: 'Featured', subtitle: 'Details', description: 'Banner detail', imageUrls: ['/banners/current.webp', 'https://res.cloudinary.com/demo/upload/v123/detail.jpg'], durationSeconds: 7, linkType: 'url', linkUrl: 'https://example.com/offer' },
      { visible: false, imageUrl: 'https://res.cloudinary.com/demo/hidden.jpg' },
      { imageUrl: 'javascript:alert(1)' },
      { imageUrl: 'https://evil.example/tracker.jpg' },
      { imageUrl: 'https://res.cloudinary.com/demo/upload/v123/banner.jpg' },
      ...Array.from({ length: 8 }, (_, index) => ({ imageUrl: `https://res.cloudinary.com/demo/${index}.jpg` })),
    ],
    banner: { bannerImageMode: 'contain', bannerTextOverlay: false, bannerAutoScrollSpeed: 1250, bannerHeight: 460 },
    homepage: { bannerFadeAnimation: false },
    bannerCycleDuration: 11,
  })

  assert.equal(result.banners.length, 6)
  assert.equal(result.banners[0].imageUrl, 'https://www.makingmagic.ca/banners/current.webp')
  assert.equal(result.banners[0].id, 'Featured slot')
  assert.equal(result.banners[0].siteIndex, 0)
  assert.deepEqual(result.banners[0].imageUrls, [
    'https://www.makingmagic.ca/banners/current.webp',
    'https://res.cloudinary.com/demo/upload/f_auto,q_auto:best,h_1000/v123/detail.jpg',
  ])
  assert.equal(result.banners[0].linkType, 'url')
  assert.equal(Object.hasOwn(result.banners[0], 'linkUrl'), false)
  assert.equal(result.banners[0].description, 'Banner detail')
  assert.equal(result.banners[0].durationSeconds, 7)
  assert.match(result.banners[1].imageUrl, /upload\/f_auto,q_auto:best,h_1000\/v123\/banner\.jpg/u)
  assert.equal(result.settings.imageMode, 'contain')
  assert.equal(result.settings.showTextOverlay, false)
  assert.equal(result.settings.fade, false)
  assert.equal(result.settings.fadeDurationMs, 1250)
  assert.equal(result.settings.height, 460)
  assert.equal(result.settings.cycleDurationSeconds, 11)
  assert.ok(result.banners.every(banner => banner.imageUrl.startsWith('https://')))
})

test('homepage banner adapter preserves modal action and text presentation controls', () => {
  const result = normalizeMpcHomepageBanners({
    pushedBanner: [{
      id: 'modal-banner', name: 'Same title', title: 'Same title', subtitle: 'Supporting line',
      description: 'Full banner description', imageUrls: ['/hero.webp', '/detail.webp'], linkType: 'modal',
      titleVisible: false, subtitleVisible: true, titleFontSizePx: 31, subtitleFontSizePx: 19,
      titleXOffsetPx: -12, titleYOffsetPx: 7, subtitleXOffsetPx: 15, subtitleYOffsetPx: -9,
    }],
  })
  assert.equal(result.banners[0].linkType, 'modal')
  assert.equal(result.banners[0].title, 'Same title')
  assert.equal(result.banners[0].titleVisible, false)
  assert.equal(result.banners[0].subtitleVisible, true)
  assert.equal(result.banners[0].titleFontSizePx, 31)
  assert.equal(result.banners[0].subtitleFontSizePx, 19)
  assert.equal(result.banners[0].titleXOffsetPx, -12)
  assert.equal(result.banners[0].titleYOffsetPx, 7)
  assert.equal(result.banners[0].subtitleXOffsetPx, 15)
  assert.equal(result.banners[0].subtitleYOffsetPx, -9)
  assert.deepEqual(result.banners[0].imageUrls, ['https://www.makingmagic.ca/hero.webp', 'https://www.makingmagic.ca/detail.webp'])
})

test('homepage banner adapter respects disabled system and every slot visibility value', () => {
  const disabledSlot = normalizeMpcHomepageBanners({
    pushedBanner: [{ id: 'first', visible: false, imageUrl: '/first.png' }],
  })
  assert.deepEqual(disabledSlot.banners, [])

  const disabledSystem = normalizeMpcHomepageBanners({
    extensionBannerEnabled: false,
    pushedBanner: [{ id: 'first', visible: true, imageUrl: '/first.png' }],
  })
  assert.deepEqual(disabledSystem.banners, [])

  const enabledSystem = normalizeMpcHomepageBanners({
    extensionBannerEnabled: true,
    pushedBanner: [{ id: 'first', visible: true, imageUrl: '/first.png' }],
  })
  assert.equal(enabledSystem.banners[0].id, 'first')
})

test('homepage banners preserve coupon and item click actions but reject unsafe link targets', () => {
  const result = normalizeMpcHomepageBanners({
    pushedBanner: [
      { name: 'Coupon', imageUrl: '/coupon.png', linkType: 'coupon', couponCode: 'MAGIC10' },
      { name: 'Item', imageUrl: '/item.png', linkType: 'item', itemSlug: 'item-slug-1' },
      { name: 'Bad link', imageUrl: '/bad.png', linkType: 'url', linkUrl: 'javascript:alert(1)' },
    ],
  })
  assert.equal(result.banners[0].linkType, 'coupon')
  assert.equal(Object.hasOwn(result.banners[0], 'couponCode'), false)
  assert.equal(result.banners[1].linkType, 'item')
  assert.equal(Object.hasOwn(result.banners[1], 'itemSlug'), false)
  assert.equal(result.banners[2].linkType, 'none')
})

test('banner display refreshes live settings and opens the selected MakingMagic banner in a new tab', async () => {
  const banner = await readFile(new URL('../src/components/MpcHomepageBanner.tsx', import.meta.url), 'utf8')
  const background = await readFile(new URL('../src/background.ts', import.meta.url), 'utf8')
  assert.match(banner, /const REFRESH_MS = 15_000/u)
  assert.match(banner, /window\.setInterval\(\(\) => \{ void load\(\) \}, REFRESH_MS\)/u)
  assert.match(banner, /type: 'mpc-open-makingmagic-banner'/u)
  assert.match(banner, /bannerKey: banner\.id/u)
  assert.match(banner, /bannerIndex: banner\.siteIndex/u)
  assert.match(banner, /durationSeconds/u)
  assert.match(banner, /const title = banner\.titleVisible \? banner\.title : ''/u)
  assert.match(banner, /banner\.titleFontSizePx/u)
  assert.match(await readFile(new URL('../src/components/App.css', import.meta.url), 'utf8'), /\.mpc-home-banner__image\s*\{[^}]*object-position:center/su)
  assert.match(background, /message\.type === 'mpc-open-makingmagic-banner'/u)
  assert.match(background, /MPC_SITE_ORIGINS\.has\(origin\)/u)
  assert.match(background, /target\.searchParams\.set\('mpcBanner', bannerKey\)/u)
  assert.match(background, /target\.searchParams\.set\('mpcBannerIndex'/u)
  assert.match(background, /chrome\.tabs\.create\(\{ url: target\.href, active: true \}\)/u)
})

test('Firefox loopback hosts are optional and production editor scripts remain declarative', async () => {
  const sourceManifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'))
  const manifest = createFirefoxManifest(sourceManifest)
  const bridgeScript = manifest.content_scripts.find(script => script.js.includes('src/bridgeContent.ts'))
  const mpcScript = manifest.content_scripts.find(script => script.js.includes('src/content.tsx'))

  assert.ok(bridgeScript)
  assert.equal(bridgeScript.run_at, 'document_start')
  assert.deepEqual(bridgeScript.matches, ['https://makingmagic.ca/*', 'https://www.makingmagic.ca/*'])
  assert.ok(manifest.content_scripts.every(script => !script.matches.some(match => /localhost|127\.0\.0\.1/u.test(match))))
  assert.ok(mpcScript)
  assert.ok(manifest.permissions.includes('scripting'))
  assert.ok(manifest.permissions.includes('activeTab'))
  assert.deepEqual(manifest.optional_host_permissions, ['https://makingmagic.ca/*', 'https://www.makingmagic.ca/*', 'http://127.0.0.1/*', 'http://localhost/*'])
  assert.ok(manifest.host_permissions.includes('https://www.makeplayingcards.com/*'))
  assert.ok(manifest.host_permissions.includes('https://api.makingmagic.ca/*'))
  assert.equal(manifest.host_permissions.includes('https://makingmagic.ca/*'), false)
  assert.equal(manifest.host_permissions.includes('https://www.makingmagic.ca/*'), false)
  assert.ok(manifest.host_permissions.every(permission => !permission.includes('localhost') && !permission.includes('127.0.0.1')))
  assert.ok(sourceManifest.host_permissions.includes('https://www.makeplayingcards.com/*'))
  assert.ok(sourceManifest.host_permissions.includes('http://127.0.0.1:4174/'))

  const transformed = createFirefoxManifest({
    ...sourceManifest,
    content_scripts: sourceManifest.content_scripts.map(script => ({
      ...script,
      js: script.js.map(file => file.replace(/\.tsx?$/u, '.js')),
    })),
  })
  assert.ok(transformed.content_scripts.some(script => script.js.includes('src/bridgeContent.js')))
  assert.ok(transformed.permissions.includes('activeTab'))
  assert.deepEqual(transformed.optional_host_permissions, manifest.optional_host_permissions)
  assert.ok(transformed.host_permissions.includes('https://api.makingmagic.ca/*'))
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

test('normalized MPC print requests reuse shared back assets and allow the 504-card product ceiling', () => {
  const request504 = {
    channel: MPC_BRIDGE_MESSAGE,
    type: 'print-request',
    requestId: request.requestId,
    name: 'Maximum project',
    count: 504,
    assets: [
      { id: 'front', dataUrl: png },
      { id: 'shared-back', dataUrl: png },
    ],
    cards: Array.from({ length: 504 }, (_, index) => ({ name: `Card ${index + 1}`, count: 1, frontAssetId: 'front', backAssetId: 'shared-back' })),
  }
  assert.equal(isCardEditorPrintRequest(request504), true)
  assert.equal(isCardEditorPrintRequest({ ...request504, count: 505 }), false)
  assert.equal(isCardEditorPrintRequest({ ...request504, cards: [{ ...request504.cards[0], backAssetId: 'missing' }] }), false)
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
