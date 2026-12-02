export type ExternalMpcPrintRequest = {
  channel: 'mcc-card-editor-mpc-bridge-v1'
  type: 'print-request'
  requestId: string
  name: string
  count: number
  frontDataUrl?: string
  backDataUrl?: string
  assets?: Array<{ id: string; byteLength: number }>
  cards?: Array<{ name: string; count: number; frontAssetId: string; backAssetId: string } | { name: string; count: number; frontDataUrl: string; backDataUrl?: string }>
}

export type ExternalMpcProjectResult =
  | { channel: 'mcc-card-editor-mpc-bridge-v1'; type: 'complete'; requestId: string; urls: string[] }
  | { channel: 'mcc-card-editor-mpc-bridge-v1'; type: 'cancelled'; requestId: string }
  | { channel: 'mcc-card-editor-mpc-bridge-v1'; type: 'failed'; requestId: string; error: string }
export type ExternalMpcProjectOutcome = Omit<Extract<ExternalMpcProjectResult, { type: 'complete' }>, 'channel' | 'requestId'>
  | Omit<Extract<ExternalMpcProjectResult, { type: 'cancelled' }>, 'channel' | 'requestId'>
  | Omit<Extract<ExternalMpcProjectResult, { type: 'failed' }>, 'channel' | 'requestId'>

export const MPC_BRIDGE_MESSAGE: 'mcc-card-editor-mpc-bridge-v1'
export const CARD_EDITOR_ORIGINS: Set<string>
export function isAllowedCardEditorUrl(value: string | undefined): boolean
export const MPC_SITE_ORIGINS: Set<string>
export function isUuid(value: unknown): value is string
export function isCardEditorBridgeProbe(value: unknown): value is { channel: typeof MPC_BRIDGE_MESSAGE; type: 'bridge-probe'; requestId: string }
export function isCardEditorAssetTransfer(value: unknown): value is { channel: typeof MPC_BRIDGE_MESSAGE; type: 'asset-transfer'; requestId: string; assetId: string; dataUrl: string }
export function isPngDataUrl(value: unknown): value is string
export function decodePngDataUrl(value: unknown): Uint8Array
export function isCardEditorPrintRequest(value: unknown): value is ExternalMpcPrintRequest
export function isProjectResult(value: unknown): value is ExternalMpcProjectResult
