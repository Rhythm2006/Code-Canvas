import assert from 'node:assert/strict'
import { discount } from '../pricing/discount.mjs'
import { checkout } from '../orders/checkout.mjs'
import { lunch } from '../orders/menu.mjs'

assert.equal(discount(1000, 'student'), 100)
assert.equal(discount(1000, 'guest'), 0)
assert.equal(checkout(lunch, 'student'), 'student lunch  $9.00')
assert.equal(checkout(lunch, 'guest'), 'guest lunch  $10.00')
console.log('All four checks passed.')
