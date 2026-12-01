export function createFirefoxManifest(manifest) {
  const isBridgeContentScript = script => script.js?.some(file => /src\/bridgeContent\.(?:ts|js)$/u.test(file))
  const bridgeScript = manifest.content_scripts?.find(isBridgeContentScript)
  const cardEditorOrigins = new Set((bridgeScript?.matches ?? []).map(match => match.replace(/\*$/u, '').replace(/\/$/u, '')))
  const { optional_host_permissions: _optionalHostPermissions, ...manifestWithoutOptionalHosts } = manifest
  return {
    ...manifestWithoutOptionalHosts,
    permissions: [...new Set([...(manifest.permissions ?? []), 'scripting', 'activeTab'])],
    // Card Editor access is granted only for the tab where the user clicks
    // the toolbar action. Keep the existing MPC host permissions unchanged.
    host_permissions: (manifest.host_permissions ?? []).filter(permission => !cardEditorOrigins.has(permission.replace(/\/$/u, ''))),
    content_scripts: (manifest.content_scripts ?? []).filter(script => !isBridgeContentScript(script)),
  }
}
