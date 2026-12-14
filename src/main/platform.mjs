import { win32 } from 'node:path'

// Renderer paths (including tab and drawing keys) always use slash separators.
// Keep native paths for the shell and filesystem operations in main.
export function uiPath(path, platform = process.platform) {
  return platform === 'win32' ? path.replaceAll('\\', '/') : path
}

export function terminal(platform = process.platform, env = process.env) {
  if (platform !== 'win32') {
    return {
      shell: env.SHELL || (platform === 'darwin' ? '/bin/zsh' : '/bin/sh'),
      args: [], enter: '\n',
      quote: (value) => "'" + value.replaceAll("'", "'\\''") + "'",
      chain: (first, next) => `${first} && ${next}`,
      invoke: '', suffix: '',
      changeDir: 'cd',
    }
  }
  // Windows PowerShell 5.1 ships with Windows and lacks the && operator.
  // It also treats smart single quotes as delimiters.
  return {
    shell: win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    args: ['-NoLogo', '-NoProfile'], enter: '\r',
    quote: (value) => "'" + value.replace(/['\u2018-\u201b]/g, char => char + char) + "'",
    chain: (first, next) => `${first}; if ($?) { ${next} }`,
    invoke: '& ', suffix: '.exe',
    changeDir: 'Set-Location -LiteralPath',
  }
}

export function runCommand(root, commands, platform = process.platform) {
  const { quote, chain, invoke, changeDir } = terminal(platform)
  const steps = commands.map((args) => invoke + args.map(quote).join(' '))
  return chain(`${changeDir} ${quote(root)}`, steps.reduceRight((next, first) => chain(first, next)))
}

export function firstExecutable(output, platform = process.platform) {
  return output.split(/\r?\n/).find((line) => line &&
    !(platform === 'win32' && /\\Microsoft\\WindowsApps\\python3?\.exe$/i.test(line))) || null
}
