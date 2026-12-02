import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_MPC_CARD_STOCK_CODE, resolveDefaultCardStock } from '../src/defaultCardStock.mjs'

test('defaults to S33 Superior Smooth when the selected product supports it', () => {
  const smooth = { code: 'PA_016', name: '(S27) Smooth' }
  const superior = { code: 'PA_059', name: '(S33) Superior Smooth' }
  assert.equal(DEFAULT_MPC_CARD_STOCK_CODE, 'PA_059')
  assert.equal(resolveDefaultCardStock([smooth, superior]), superior)
})

test('falls back to the first catalog option when S33 is not supported', () => {
  const options = [{ code: 'PA_016', name: '(S27) Smooth' }, { code: 'PA_014', name: '(S30) Standard Smooth' }]
  assert.equal(resolveDefaultCardStock(options), options[0])
  assert.equal(resolveDefaultCardStock([]), undefined)
})
