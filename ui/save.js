import { sameRules } from '../lib/shared.js'
import { fileFormat, storedText } from '../lib/format.js'
import { fileEndpoint, fileTarget, payload } from './model.js'

const refusals = new Set(['STALE_RULES', 'STALE_VERSION', 'INVALID_FILE', 'ACCESS_DENIED', 'INVALID_REQUEST', 'INVALID_TEXT',
  'UNSAFE_PATH', 'NOT_FILE', 'TOO_LARGE', 'SESSION_UNAVAILABLE', 'POLICY_UNAVAILABLE', 'OUTSIDE_WORKSPACE',
  'READ_ONLY', 'FILE_ACCESS_DENIED', 'RULE_LIMIT', 'RULE_NAME', 'RULE_TEXT', 'DUPLICATE_ID', 'TOTAL_LIMIT', 'ACTIVE_LIMIT'])

// A success frame alone is not a receipt. Verify the version and the exact
// target, including the bytes hidden by the editor's LF normalization.
function outcome(doc, value) {
  if (!value || typeof value !== 'object') return 'unknown'
  if (doc.kind === 'rules') {
    if (!Number.isSafeInteger(value.revision) || value.revision < doc.revision || !Array.isArray(value.rules)) return 'unknown'
    if (value.revision === doc.revision) return 'unchanged'
    return sameRules(doc.rules, value.rules) ? 'match' : 'conflict'
  }
  const { file, text } = doc
  if (value.id !== file.id || value.workspaceId !== file.workspaceId || value.path !== file.path || value.scope !== file.scope ||
      typeof value.text !== 'string') return 'unknown'
  if (value.version === file.version) return 'unchanged'
  if (value.version === null && value.status === 'missing') return 'conflict'
  if (typeof value.version !== 'string' || !value.version || value.status !== 'exists' || !value.format) return 'unknown'
  if (value.text !== text) return 'conflict'
  const bytes = storedText(file.format, text)
  const format = fileFormat(bytes)
  return value.size === new TextEncoder().encode(bytes).length && value.format.bom === format.bom &&
    value.format.eol === format.eol && value.format.mixed === format.mixed && value.format.finalNewline === format.finalNewline
    ? 'match' : 'conflict'
}

// Never replay an ambiguous write. Only a fresh, matching version can settle it.
export async function commitDraft(doc, sessionId, call) {
  if (sessionId === undefined) throw { code: 'SESSION_UNAVAILABLE' }
  const rules = doc.kind === 'rules'
  const input = payload(doc, sessionId)
  if (!rules && doc.file.workspaceId && sessionId !== null) input.policySessionId = sessionId
  let failure
  try {
    const value = await call(rules ? 'saveRules' : fileEndpoint('save', doc.file), input)
    if (outcome(doc, value) === 'match') return { value, verified: false }
  } catch (error) {
    if (refusals.has(error?.code)) throw error
    failure = error?.code
  }
  let fresh, state
  try {
    fresh = rules ? await call('list', { sessionId }) : await call(fileEndpoint('read', doc.file), fileTarget(doc.file, sessionId))
    state = outcome(doc, fresh)
  } catch { throw { code: 'UNKNOWN_SAVE' } }
  if (state === 'match') return { value: rules ? { rules: fresh.rules, revision: fresh.revision } : fresh, verified: true }
  if (state === 'conflict') throw { code: rules ? 'STALE_RULES' : 'STALE_VERSION' }
  if (state === 'unchanged' && rules && failure === 'STORAGE_FAILED') throw { code: failure }
  throw { code: 'UNKNOWN_SAVE' }
}

export function singleFlight() {
  let pending = false
  return async (task, onBusy) => {
    if (pending) return onBusy?.()
    pending = true
    try { return await task() } finally { pending = false }
  }
}
