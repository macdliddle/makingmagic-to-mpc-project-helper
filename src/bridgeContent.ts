import { installCardEditorBridge } from './bridgeContentRuntime.mjs'

installCardEditorBridge({
  windowRef: window as unknown as Window & Record<string, unknown>,
  runtime: chrome.runtime,
  appUrl: window.location.href,
  onDiagnostic: __FIREFOX__ ? (stage: string) => console.debug('[makingmagic-to-mpc-project-helper:bridge]', stage) : undefined,
})
