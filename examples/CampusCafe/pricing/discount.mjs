export function discount(cents, customer) {
  if (customer !== 'student') return 0

  const rate = 0.10
  return Math.round(cents * rate)
}
