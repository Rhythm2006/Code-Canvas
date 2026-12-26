import { checkout } from './orders/checkout.mjs'
import { lunch } from './orders/menu.mjs'

console.log(checkout(lunch, 'student'))
console.log(checkout(lunch, 'guest'))
