import type { CardStock } from './types/mpc'

export const DEFAULT_MPC_CARD_STOCK_CODE: 'PA_059'
export function resolveDefaultCardStock(availableCardStocks: CardStock[], preferredCode?: string): CardStock | undefined
