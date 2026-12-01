import { installCardEditorBridge } from './bridgeContentRuntime.mjs'

installCardEditorBridge({ windowRef: window as unknown as Window & Record<string, unknown>, runtime: chrome.runtime, appOrigin: location.origin })
