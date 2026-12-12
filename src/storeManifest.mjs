const isLoopbackPattern = value => /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//iu.test(value)
const editorHosts = new Set(['https://makingmagic.ca/*', 'https://www.makingmagic.ca/*'])
const isEditorBridge = script => script.js?.some(file => /(?:^|\/)bridgeContent\.(?:js|ts)$/u.test(file))

export function createStoreManifest(manifest) {
  const firefox = Boolean(manifest.browser_specific_settings?.gecko)
  return {
    ...manifest,
    host_permissions: (manifest.host_permissions ?? []).filter(permission => !isLoopbackPattern(permission)),
    optional_host_permissions: (manifest.optional_host_permissions ?? []).filter(permission => editorHosts.has(permission) || (firefox && isLoopbackPattern(permission))),
    content_scripts: (manifest.content_scripts ?? []).flatMap(script => {
      if (!isEditorBridge(script)) return [script]
      const productionMatches = (script.matches ?? []).filter(match => editorHosts.has(match))
      return productionMatches.length ? [{ ...script, matches: productionMatches, include_globs: undefined }] : []
    }),
  }
}
