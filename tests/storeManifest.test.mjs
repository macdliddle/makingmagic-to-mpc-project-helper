import test from 'node:test'
import assert from 'node:assert/strict'
import { createStoreManifest } from '../src/storeManifest.mjs'
import { readFile } from 'node:fs/promises'

test('store manifest excludes loopback access and retains only production editor bridge access', async () => {
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'))
  assert.equal(manifest.name, 'MakingMagic to MPC Project Helper 2.204.0')
  const result = createStoreManifest(manifest)
  assert.ok(result.host_permissions.includes('https://api.makingmagic.ca/*'))
  assert.ok(result.host_permissions.includes('https://www.makeplayingcards.com/*'))
  assert.deepEqual(result.optional_host_permissions, ['https://makingmagic.ca/*', 'https://www.makingmagic.ca/*'])
  assert.equal(result.host_permissions.some(value => value.includes('localhost') || value.includes('127.0.0.1')), false)
  const bridge = result.content_scripts.find(script => script.js?.some(file => /bridgeContent\.(?:js|ts)$/u.test(file)))
  assert.deepEqual(bridge.matches, ['https://makingmagic.ca/*', 'https://www.makingmagic.ca/*'])
  assert.equal(bridge.include_globs, undefined)
})

test('Firefox store manifest declares optional loopback access without declarative localhost injection', async () => {
  const { createFirefoxManifest } = await import('../src/firefoxManifest.mjs')
  const source = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'))
  const firefox = { ...createFirefoxManifest({ ...source, permissions: ['scripting'], background: { scripts: ['src/background.ts'] } }),
    browser_specific_settings: { gecko: { id: 'makingmagic-to-mpc-project-helper@makingmagic.ca', data_collection_permissions: { required: ['websiteContent'] } } } }
  const result = createStoreManifest(firefox)
  assert.equal(result.host_permissions.some(value => value.includes('localhost') || value.includes('127.0.0.1')), false)
  assert.deepEqual(result.optional_host_permissions, ['https://makingmagic.ca/*', 'https://www.makingmagic.ca/*', 'http://127.0.0.1/*', 'http://localhost/*'])
  assert.deepEqual(result.browser_specific_settings.gecko.data_collection_permissions.required, ['websiteContent'])
  const bridge = result.content_scripts.find(script => script.js?.some(file => /bridgeContent\.(?:js|ts)$/u.test(file)))
  assert.ok(result.content_scripts.every(script => !script.matches.some(match => match.includes('127.0.0.1') || match.includes('localhost'))))
  assert.deepEqual(bridge.matches, ['https://makingmagic.ca/*', 'https://www.makingmagic.ca/*'])
})
