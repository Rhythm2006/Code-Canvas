// npm can strip the executable bit from the macOS helper in node-pty's
// prebuilds. Restore it before either development or packaging.
if (process.platform === 'darwin') {
  const { chmodSync } = require('node:fs')
  const { join } = require('node:path')
  const arch = 'darwin-' + process.arch
  chmodSync(join(__dirname, '..', 'node_modules', 'node-pty', 'prebuilds', arch, 'spawn-helper'), 0o755)
}
