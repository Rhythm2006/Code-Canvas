import { discount } from './discount.mjs'

export function total(items, customer) {
  const subtotal = items.reduce((sum, item) => sum + item.cents, 0)
  return subtotal - discount(subtotal, customer)
}
