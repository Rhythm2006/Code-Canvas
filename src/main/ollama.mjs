import { request } from 'node:http'
import { assertPrompt } from '../shared/context.mjs'

// Node's direct HTTP client does not follow redirects. The renderer cannot set
// the server, port, route, system instructions or tools.
export function localRequest(path, payload, signal, port = 11434) {
  return new Promise((resolve,reject) => {
    const body = payload && JSON.stringify(payload)
    const req = request({
      hostname: '127.0.0.1', port, path, signal, agent: false,
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type':'application/json', 'Content-Length':Buffer.byteLength(body) } : {},
    }, res => {
      if (res.statusCode !== 200) {
        res.destroy()
        reject(new Error('Ollama rejected the request. Check the selected model and available memory.'))
        return
      }
      const chunks = []
      let bytes = 0
      res.on('data', chunk => {
        bytes += chunk.length
        if (bytes > 2 * 1024 * 1024) {
          reject(new Error('Ollama response too large.'))
          res.destroy()
        } else chunks.push(chunk)
      })
      res.on('error', () => reject(new Error('Ollama response interrupted.')))
      res.on('end', () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))) }
        catch { reject(new Error('Unexpected Ollama response.')) }
      })
    })
    req.on('error', () => reject(new Error(signal.aborted ? 'Ollama request cancelled or timed out.' :
      'Cannot reach Ollama. Start it locally on port 11434, or use the preview without AI.')))
    req.end(body)
  })
}

function remote(model) {
  return model.remote_model || model.remote_host || model.details?.remote_model || model.details?.remote_host
}

export async function installedModels(call = localRequest) {
  const data = await call('/api/tags', null, AbortSignal.timeout(5000))
  if (!Array.isArray(data?.models)) throw new Error('Cannot read the local model list.')
  return data.models.filter(m => typeof m?.name === 'string' && /^[\w.-]+(?:\/[\w.-]+)*(?::[\w.-]+)?$/.test(m.name) &&
    !/cloud/i.test(m.name) && !remote(m) && m.size > 0).map(m => m.name)
}

export async function askLocal({ model, prompt, approved, choices }, signal, call = localRequest) {
  if (approved !== true) throw new Error('Confirm the preview before sending.')
  assertPrompt(prompt)
  // The structured response carries IDs only. No additional source text can
  // enter the request through the schema. Never fall back to free text.
  if (choices !== undefined && (!Array.isArray(choices) || !choices.length || choices.length > 10 ||
      choices.some(id => typeof id !== 'string' || !/^S[1-9]\d{0,2}$/.test(id) || !prompt.includes('['+id+']'))))
    throw new Error('Invalid evidence selection.')
  if (!(await installedModels(call)).includes(model)) throw new Error('Choose an installed local model.')
  const info = await call('/api/show', { model }, signal)
  if (!info || remote(info) || !info.details?.format) throw new Error('Could not verify a local model.')
  const result = await call('/api/generate', {
    model, prompt, stream: false, think: false,
    ...(choices && { format:{type:'array',minItems:1,maxItems:5,items:{type:'string',enum:['Unknown',...choices]}} }),
    options: { temperature: 0, num_predict: choices ? 64 : 240, num_ctx: prompt.length > 8000 ? 8192 : 4096 },
  }, signal)
  if (typeof result?.response !== 'string' || !result.response.trim()) throw new Error('The model returned no answer.')
  if (choices) {
    let ids
    try { ids = JSON.parse(result.response) } catch { /* Rejected below. */ }
    if (!Array.isArray(ids) || !ids.length || ids.length > 5 ||
        ids.some(id => id !== 'Unknown' && !choices.includes(id)))
      throw new Error('The model returned unsupported evidence. Use Source answer to inspect the selection.')
    return [...new Set(ids)]
  }
  return result.response.trim().slice(0,24000)
}
