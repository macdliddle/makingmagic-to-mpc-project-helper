import { CARD_EDITOR_ORIGINS, isCardEditorBridgeProbe, isCardEditorPrintRequest, MPC_BRIDGE_MESSAGE } from './bridgeProtocol.mjs'

export function installCardEditorBridge({ windowRef, runtime, appOrigin = windowRef.location.origin, onDiagnostic = (_stage) => {} }) {
  if (appOrigin !== windowRef.location.origin || !CARD_EDITOR_ORIGINS.has(appOrigin)) return
  const bridgeInstallMarker = '__MCC_MPC_HELPER_BRIDGE_INSTALLED__'

  if (!windowRef[bridgeInstallMarker]) {
    windowRef[bridgeInstallMarker] = true
    onDiagnostic('content_script_started')

    runtime.onMessage.addListener(message => {
      if (message?.channel !== MPC_BRIDGE_MESSAGE || !['complete', 'cancelled', 'failed'].includes(message.type)) return
      windowRef.postMessage(message, appOrigin)
    })

    windowRef.addEventListener('message', event => {
      if (event.source !== windowRef || event.origin !== appOrigin || event.data?.channel !== MPC_BRIDGE_MESSAGE) return

      if (isCardEditorBridgeProbe(event.data)) {
        onDiagnostic('page_probe_received')
        void runtime.sendMessage({
          channel: MPC_BRIDGE_MESSAGE,
          type: 'bridge-health-check',
          requestId: event.data.requestId,
        }).then(response => {
          if (!response?.ready) throw new Error('background_unavailable')
          onDiagnostic('background_ready')
          windowRef.postMessage({
            channel: MPC_BRIDGE_MESSAGE,
            type: 'bridge-ready',
            requestId: event.data.requestId,
            extensionVersion: response.extensionVersion,
            bridgeProtocolVersion: response.bridgeProtocolVersion,
          }, appOrigin)
        }).catch(() => {
          onDiagnostic('background_unavailable')
          windowRef.postMessage({
            channel: MPC_BRIDGE_MESSAGE,
            type: 'bridge-unavailable',
            requestId: event.data.requestId,
          }, appOrigin)
        })
        return
      }

      if (!isCardEditorPrintRequest(event.data)) return
      void runtime.sendMessage({
        ...event.data,
        type: 'card-editor-mpc-request',
        channel: MPC_BRIDGE_MESSAGE,
      }).then(response => {
        if (response?.accepted) {
          windowRef.postMessage({ channel: MPC_BRIDGE_MESSAGE, type: 'accepted', requestId: event.data.requestId }, appOrigin)
          return
        }
        windowRef.postMessage({
          channel: MPC_BRIDGE_MESSAGE,
          type: 'failed',
          requestId: event.data.requestId,
          error: response?.error ?? 'MPC Project Helper could not accept this request.',
        }, appOrigin)
      }).catch(() => windowRef.postMessage({
        channel: MPC_BRIDGE_MESSAGE,
        type: 'failed',
        requestId: event.data.requestId,
        error: 'MPC Project Helper could not be reached. Check that the extension is enabled.',
      }, appOrigin))
    })
  }

  // A repeated toolbar click re-announces the already-installed bridge. This
  // message is fixed-shape and contains no card data.
  windowRef.postMessage({ channel: MPC_BRIDGE_MESSAGE, type: 'bridge-injected' }, appOrigin)
  onDiagnostic('bridge_injected_announced')
}
