export function createFirefoxManifest(manifest) {
  const isBridgeContentScript = script => script.js?.some(file => /src\/bridgeContent\.(?:ts|js)$/u.test(file))
  const normalizeOriginPattern = value => value.replace(/\/?\*$/u, '').replace(/\/$/u, '')
  const bridgeScript = manifest.content_scripts?.find(isBridgeContentScript)
  const localBridgeGlobs = (bridgeScript?.matches ?? []).filter(value => {
    try {
      const url = new URL(value.replace(/\*.*$/u, ''))
      return url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)
    } catch {
      return false
    }
  })
  const localBridgeMatches = [...new Set(localBridgeGlobs.map(glob => `http://${new URL(glob).hostname}/*`))]
  const productionBridgeMatches = (bridgeScript?.matches ?? []).filter(value => {
    try {
      const url = new URL(value.replace(/\*.*$/u, ''))
      return url.protocol === 'https:' && ['makingmagic.ca', 'www.makingmagic.ca'].includes(url.hostname)
    } catch { return false }
  })
  const productionBridgeOrigins = new Set(productionBridgeMatches.map(normalizeOriginPattern))
  const cardEditorOrigins = new Set((bridgeScript?.matches ?? []).map(normalizeOriginPattern))
  const { optional_host_permissions: optionalHosts = [], ...manifestWithoutOptionalHosts } = manifest
  const optionalCardEditorHosts = [...productionBridgeMatches]
  return {
    ...manifestWithoutOptionalHosts,
    permissions: [...new Set([...(manifest.permissions ?? []), 'scripting', 'activeTab'])],
    // Firefox match patterns cannot specify ports. include_globs below limits
    // automatic injection to the configured loopback URLs, including ports.
    host_permissions: [
      ...(manifest.host_permissions ?? []).filter(permission =>
        !cardEditorOrigins.has(normalizeOriginPattern(permission)) &&
        !productionBridgeOrigins.has(normalizeOriginPattern(permission)) &&
        !permission.includes('127.0.0.1') &&
        !permission.includes('localhost') &&
        (!permission.includes('makingmagic.ca') || permission === 'https://api.makingmagic.ca/*' || productionBridgeOrigins.has(normalizeOriginPattern(permission)))),
      'http://127.0.0.1/*',
      'http://localhost/*',
    ],
    // Production editor access is requested from the toolbar click so Firefox
    // can show the permission prompt in a user gesture. Once granted, the
    // static content script runs automatically on later editor visits.
    optional_host_permissions: [...new Set([
      ...optionalHosts.filter(permission => !permission.includes('127.0.0.1') && !permission.includes('localhost')),
      ...optionalCardEditorHosts,
    ])],
    content_scripts: (manifest.content_scripts ?? []).flatMap(script => {
      if (!isBridgeContentScript(script)) return [script]
      const { include_globs: _includeGlobs, ...bridgeScriptBase } = script
      return [
        ...(localBridgeMatches.length ? [{ ...bridgeScriptBase, matches: localBridgeMatches, include_globs: localBridgeGlobs }] : []),
        ...(productionBridgeMatches.length ? [{ ...bridgeScriptBase, matches: productionBridgeMatches }] : []),
      ]
    }),
  }
}
