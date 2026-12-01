export function createFirefoxManifest(manifest) {
  const isBridgeContentScript = script => script.js?.some(file => /src\/bridgeContent\.(?:ts|js)$/u.test(file))
  const normalizeOriginPattern = value => value.replace(/\/?\*$/u, '').replace(/\/$/u, '')
  const bridgeScript = manifest.content_scripts?.find(isBridgeContentScript)
  const localBridgeMatches = (bridgeScript?.matches ?? []).filter(value => {
    try {
      const url = new URL(value.replace(/\*.*$/u, ''))
      return url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname)
    } catch {
      return false
    }
  })
  const cardEditorOrigins = new Set((bridgeScript?.matches ?? []).map(normalizeOriginPattern))
  const { optional_host_permissions: _optionalHostPermissions, ...manifestWithoutOptionalHosts } = manifest
  return {
    ...manifestWithoutOptionalHosts,
    permissions: [...new Set([...(manifest.permissions ?? []), 'scripting', 'activeTab'])],
    // Firefox match patterns cannot scope permissions by port. Grant the
    // bridge access to loopback hosts so it can load automatically, while
    // background.ts continues to authorize only the exact editor origins
    // (currently localhost/127.0.0.1 on port 4174 or 5173).
    host_permissions: [
      ...(manifest.host_permissions ?? []).filter(permission =>
        !cardEditorOrigins.has(normalizeOriginPattern(permission)) &&
        !permission.includes('127.0.0.1') &&
        !permission.includes('localhost') &&
        !permission.includes('makingmagic.ca')),
      'http://127.0.0.1/*',
      'http://localhost/*',
    ],
    content_scripts: (manifest.content_scripts ?? []).flatMap(script => {
      if (!isBridgeContentScript(script)) return [script]
      return localBridgeMatches.length ? [{ ...script, matches: localBridgeMatches }] : []
    }),
  }
}
