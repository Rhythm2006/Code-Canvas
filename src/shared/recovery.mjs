// A matching name is only a hint. An interrupted write may be incomplete,
// and files in a checkout may have been created by someone else.
export function recoveryLabel(name) {
  const match = /^\.code-canvas-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}-(.+)\.tmp$/i.exec(name)
  return match && 'Recovery copy · ' + match[1]
}
