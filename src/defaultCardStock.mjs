export const DEFAULT_MPC_CARD_STOCK_CODE = 'PA_059'

export function resolveDefaultCardStock(availableCardStocks, preferredCode = DEFAULT_MPC_CARD_STOCK_CODE) {
  return availableCardStocks.find(cardStock => cardStock.code === preferredCode) ?? availableCardStocks[0]
}
