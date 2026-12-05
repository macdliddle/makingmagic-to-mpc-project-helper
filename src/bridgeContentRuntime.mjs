import { isAllowedCardEditorUrl, isCardEditorAssetTransfer, isCardEditorBridgeProbe, isCardEditorPrintRequest, MPC_BRIDGE_MESSAGE } from './bridgeProtocol.mjs'

export function installCardEditorBridge({ windowRef, runtime, appOrigin = windowRef.location.origin, appUrl = windowRef.location.href ?? `${windowRef.location.origin}/`, onDiagnostic = (_stage) => {} }) {
  if (appOrigin !== windowRef.location.origin || !isAllowedCardEditorUrl(appUrl)) return
  const bridgeInstallMarker = '__MCC_MPC_HELPER_BRIDGE_INSTALLED__'

  if (!windowRef[bridgeInstallMarker]) {
    windowRef[bridgeInstallMarker] = true
    onDiagnostic('content_script_started')

    runtime.onMessage.addListener(message => {
      if (message?.channel !== MPC_BRIDGE_MESSAGE || !['accepted', 'upload-started', 'complete', 'cancelled', 'failed'].includes(message.type)) return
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

      if (isCardEditorAssetTransfer(event.data)) {
        void runtime.sendMessage({
          channel: MPC_BRIDGE_MESSAGE,
          type: 'card-editor-mpc-asset-transfer',
          requestId: event.data.requestId,
          assetId: event.data.assetId,
          dataUrl: event.data.dataUrl,
        }).then(response => {
          windowRef.postMessage({
            channel: MPC_BRIDGE_MESSAGE,
            type: 'asset-stored',
            requestId: event.data.requestId,
            assetId: event.data.assetId,
            stored: response?.accepted === true,
            ready: response?.ready === true,
            ...(response?.error ? { error: response.error } : {}),
          }, appOrigin)
        }).catch(() => windowRef.postMessage({
          channel: MPC_BRIDGE_MESSAGE,
          type: 'asset-stored',
          requestId: event.data.requestId,
          assetId: event.data.assetId,
          stored: false,
          error: 'MakingMagic to MPC Project Helper 2.202.0 could not store this image. Check local extension storage and retry.',
        }, appOrigin))
        return
      }

      if (event.data?.type === 'mpc-window-action'
        && typeof event.data.requestId === 'string'
        && ['focus', 'cancel'].includes(event.data.action)) {
        void runtime.sendMessage({
          channel: MPC_BRIDGE_MESSAGE,
          type: 'mpc-window-action',
          requestId: event.data.requestId,
          action: event.data.action,
        }).then(response => windowRef.postMessage({
          channel: MPC_BRIDGE_MESSAGE,
          type: 'mpc-window-action-result',
          requestId: event.data.requestId,
          action: event.data.action,
          accepted: response?.accepted === true,
        }, appOrigin)).catch(() => windowRef.postMessage({
          channel: MPC_BRIDGE_MESSAGE,
          type: 'mpc-window-action-result',
          requestId: event.data.requestId,
          action: event.data.action,
          accepted: false,
        }, appOrigin))
        return
      }

      if (!isCardEditorPrintRequest(event.data)) return
      void runtime.sendMessage({
        ...event.data,
        type: 'card-editor-mpc-request',
        channel: MPC_BRIDGE_MESSAGE,
      }).then(response => {
        if (response?.accepted) {
          windowRef.postMessage({ channel: MPC_BRIDGE_MESSAGE, type: 'transfer-started', requestId: event.data.requestId }, appOrigin)
          return
        }
        windowRef.postMessage({
          channel: MPC_BRIDGE_MESSAGE,
          type: 'failed',
          requestId: event.data.requestId,
          error: response?.error ?? 'MakingMagic to MPC Project Helper 2.202.0 could not accept this request.',
        }, appOrigin)
      }).catch(() => windowRef.postMessage({
        channel: MPC_BRIDGE_MESSAGE,
        type: 'failed',
        requestId: event.data.requestId,
        error: 'MakingMagic to MPC Project Helper 2.202.0 could not be reached. Check that the extension is enabled.',
      }, appOrigin))
    })
  }

  // A repeated toolbar click re-announces the already-installed bridge. This
  // message is fixed-shape and contains no card data.
  windowRef.postMessage({ channel: MPC_BRIDGE_MESSAGE, type: 'bridge-injected' }, appOrigin)
  onDiagnostic('bridge_injected_announced')
}
