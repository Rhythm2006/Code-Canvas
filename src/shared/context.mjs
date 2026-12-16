export const maxFiles = 12
export const maxPrompt = 16000
export const goals = {
  explain: 'Explain how these files fit together. Suggest a reading order and explain the evidence for it.',
  change: 'Review a possible change to the first file. Trace selected dependents and identify what needs checking.',
  test: 'Design a short test plan for these files. Give concrete scenarios, expected results and remaining questions.',
}

// Conservative exclusions, not a guarantee. No source text enters a brief without opt-in.
const sensitive = /(?:api[-_ ]?key|access[-_ ]?key|secret|passw(?:or)?d|private[-_ ]?key|client[-_ ]?key|auth[-_ ]?token|access[-_ ]?token|refresh[-_ ]?token|credentials?|bearer\s|-----BEGIN [^-]*KEY|AKIA[A-Z0-9]{16}|github_pat_|gh[pousr]_|sk-[a-z0-9_-]{12}|xox[baprs]-|[a-z0-9+_-]{48,}|[a-z]+:\/\/[^/\s]+:[^/\s]+@)/i
const controls = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/
export const unsafeText = s => sensitive.test(s) || controls.test(s) ||
  /(?:^|[\s"'_.-])(?:token|pwd|authorization|database_url|connectionstring)["'\s]*[:=]/im.test(s)

export function allowedPath(id) {
  return typeof id === 'string' && id.length > 0 && id.length <= 220 &&
    !unsafeText(id) && !/[\\:\r\n`<>]/.test(id) &&
    !id.split('/').some(part => !part || part.startsWith('.') ||
      /^(?:env|config|tokens?|id_rsa|id_ed25519|keystore|vault|keyring|auth|certs?|keys?)(?:[._-]|$)/i.test(part)) &&
    !/\.(?:pem|crt|p12|key|pfx|jks|env|kdbx|der)(?:\.|$)/i.test(id)
}

export function checkSource(id, text) {
  if (!allowedPath(id) || typeof text !== 'string' || unsafeText(text))
    throw new Error('Excerpt excluded. The file may contain sensitive data.')
}

export function excerptFor(id, text) {
  checkSource(id,text)
  const lines = text.split(/\r\n|[\r\n\u2028\u2029]/)
  const selected = []
  let size = 0
  for (const line of lines.slice(0, 30)) {
    if (size + line.length + 1 > 2400) break
    size += line.length + 1
    selected.push(line)
  }
  if (!selected.join('').trim()) throw new Error('No readable excerpt fits the preview limit.')
  return { lines: selected, clipped: selected.length < lines.length }
}

export function assertPrompt(prompt) {
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > maxPrompt)
    throw new Error('Reduce the selection or remove excerpts to fit 16,000 characters.')
  if (unsafeText(prompt)) throw new Error('Potential sensitive content detected. Review your question and selection.')
}
