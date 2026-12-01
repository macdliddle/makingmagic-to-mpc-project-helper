import { isCardEditorBridgeProbe, isCardEditorPrintRequest, MPC_BRIDGE_MESSAGE } from './bridgeProtocol.mjs'

const appOrigin = location.origin

chrome.runtime.onMessage.addListener(message => {
  if (message?.channel !== MPC_BRIDGE_MESSAGE || !['complete', 'cancelled', 'failed'].includes(message.type)) return
  window.postMessage(message, appOrigin)
})

window.addEventListener('message', event => {
  if (event.source !== window || event.origin !== appOrigin || event.data?.channel !== MPC_BRIDGE_MESSAGE) return

  if (isCardEditorBridgeProbe(event.data)) {
    void chrome.runtime.sendMessage({
      channel: MPC_BRIDGE_MESSAGE,
      type: 'bridge-health-check',
      requestId: event.data.requestId,
    }).then(response => {
      if (!response?.ready) throw new Error('background_unavailable')
      window.postMessage({
        channel: MPC_BRIDGE_MESSAGE,
        type: 'bridge-ready',
        requestId: event.data.requestId,
        extensionVersion: response.extensionVersion,
        bridgeProtocolVersion: response.bridgeProtocolVersion,
      }, appOrigin)
    }).catch(() => window.postMessage({
      channel: MPC_BRIDGE_MESSAGE,
      type: 'bridge-unavailable',
      requestId: event.data.requestId,
    }, appOrigin))
    return
  }

  if (!isCardEditorPrintRequest(event.data)) return
  void chrome.runtime.sendMessage({
    ...event.data,
    type: 'card-editor-mpc-request',
    channel: MPC_BRIDGE_MESSAGE,
  }).then(response => {
    if (response?.accepted) {
      window.postMessage({ channel: MPC_BRIDGE_MESSAGE, type: 'accepted', requestId: event.data.requestId }, appOrigin)
      return
    }
    window.postMessage({
      channel: MPC_BRIDGE_MESSAGE,
      type: 'failed',
      requestId: event.data.requestId,
      error: response?.error ?? 'MPC Project Helper could not accept this request.',
    }, appOrigin)
  }).catch(() => window.postMessage({
    channel: MPC_BRIDGE_MESSAGE,
    type: 'failed',
    requestId: event.data.requestId,
    error: 'MPC Project Helper could not be reached. Check that the extension is enabled.',
  }, appOrigin))
})
