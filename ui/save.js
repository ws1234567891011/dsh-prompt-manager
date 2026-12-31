import { exactRules, validRuleSnapshot } from '../lib/shared.js'
import { ruleSnapshot, sameEntry, validVersion } from './snapshots.js'
import { fileEndpoint, fileTarget, matchesStoredFile, payload } from './model.js'

const refusals = new Set(['STALE_RULES', 'STALE_VERSION', 'INVALID_FILE', 'ACCESS_DENIED', 'INVALID_REQUEST', 'INVALID_TEXT',
  'UNSAFE_PATH', 'NOT_FILE', 'TOO_LARGE', 'SESSION_UNAVAILABLE', 'POLICY_UNAVAILABLE', 'OUTSIDE_WORKSPACE',
  'READ_ONLY', 'FILE_ACCESS_DENIED', 'RULE_LIMIT', 'RULE_NAME', 'RULE_TEXT', 'DUPLICATE_ID', 'TOTAL_LIMIT', 'ACTIVE_LIMIT'])

// A success frame alone is not a receipt. Verify the version and the exact
// target, including the bytes hidden by the editor's LF normalization.
function outcome(doc, value) {
  if (!value || typeof value !== 'object') return 'unknown'
  if (doc.kind === 'rules') {
    if (!validRuleSnapshot(value) || value.revision < doc.revision) return 'unknown'
    if (value.revision === doc.revision) return exactRules(doc.base, value.rules) ? 'unchanged' : 'unknown'
    return value.revision === doc.revision + 1 && exactRules(doc.rules, value.rules) ? 'match' : 'conflict'
  }
  const { file, text } = doc
  if (!sameEntry(file, value) || typeof value.text !== 'string' || value.name !== file.name ||
      value.directory !== file.directory || (value.workspaceTitle != null && typeof value.workspaceTitle !== 'string')) return 'unknown'
  if (value.version === file.version) return 'unchanged'
  if (value.version === null && value.status === 'missing') return 'conflict'
  if (!validVersion(value.version) || value.status !== 'exists' || !value.format) return 'unknown'
  if (value.text !== text) return 'conflict'
  return matchesStoredFile(file, text, value) ? 'match' : 'conflict'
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
    if (outcome(doc, value) === 'match') return { value: rules ? ruleSnapshot(value) : value, verified: false }
  } catch (error) {
    if (refusals.has(error?.code)) throw error
    failure = error?.code
  }
  let fresh, state
  try {
    fresh = rules ? await call('list', { sessionId }) : await call(fileEndpoint('read', doc.file), fileTarget(doc.file, sessionId))
    state = outcome(doc, fresh)
  } catch { throw { code: 'UNKNOWN_SAVE' } }
  if (state === 'match') return { value: rules ? ruleSnapshot(fresh) : fresh, verified: true }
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
