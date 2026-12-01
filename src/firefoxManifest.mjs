export function createFirefoxManifest(manifest) {
  const isBridgeContentScript = script => script.js?.some(file => /src\/bridgeContent\.(?:ts|js)$/u.test(file))
  const productionOrigins = new Set(['https://makingmagic.ca', 'https://www.makingmagic.ca'])
  const localOrigins = new Set(['http://127.0.0.1:4174', 'http://localhost:4174', 'http://127.0.0.1:5173', 'http://localhost:5173'])
  const patternDetails = value => {
    try {
      const url = new URL(value.replace(/\*$/u, ''))
      return { origin: url.origin, pathname: url.pathname }
    } catch {
      return { origin: '', pathname: '' }
    }
  }
  const isProductionCardEditorMatch = value => {
    const { origin, pathname } = patternDetails(value)
    return productionOrigins.has(origin)
      && (pathname === '/tools/card-editor' || pathname === '/tools/card-editor/')
  }
  const bridgeScript = manifest.content_scripts?.find(isBridgeContentScript)
  const productionBridgeMatches = (bridgeScript?.matches ?? []).filter(isProductionCardEditorMatch)
  const { optional_host_permissions: _optionalHostPermissions, ...manifestWithoutOptionalHosts } = manifest
  return {
    ...manifestWithoutOptionalHosts,
    permissions: [...new Set([...(manifest.permissions ?? []), 'scripting', 'activeTab'])],
    // Production gets a persistent host grant for automatic bridge loading.
    // Local development remains activeTab-only because Firefox match patterns
    // cannot constrain a grant to a specific localhost port.
    host_permissions: (manifest.host_permissions ?? []).filter(permission => {
      const { origin } = patternDetails(permission)
      return !localOrigins.has(origin)
    }),
    content_scripts: (manifest.content_scripts ?? []).flatMap(script => {
      if (!isBridgeContentScript(script)) return [script]
      if (productionBridgeMatches.length === 0) return []
      return [{ ...script, matches: productionBridgeMatches }]
    }),
  }
}
