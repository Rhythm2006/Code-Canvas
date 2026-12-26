import { total } from '../pricing/total.mjs'
import { money } from './receipt.mjs'

export function checkout(items, customer) {
  const amount = total(items, customer)
  return customer + ' lunch  ' + money(amount)
}
