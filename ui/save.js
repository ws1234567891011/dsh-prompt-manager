import { sameRules } from '../lib/shared.js'
import { fileEndpoint, fileTarget, payload } from './model.js'

// Never replay an ambiguous write. Only a fresh, matching version can settle it.
export async function commitDraft(doc, sessionId, call) {
  const rules = doc.kind === 'rules'
  try {
    const value = await call(rules ? 'saveRules' : fileEndpoint('save', doc.file), payload(doc))
    return { value, verified: false }
  } catch (error) {
    if (['STALE_RULES', 'STALE_VERSION', 'INVALID_FILE', 'ACCESS_DENIED', 'INVALID_REQUEST', 'INVALID_TEXT',
      'UNSAFE_PATH', 'NOT_FILE', 'TOO_LARGE'].includes(error?.code)) throw error
    let fresh
    try {
      fresh = rules ? await call('list', { sessionId }) : await call(fileEndpoint('read', doc.file), fileTarget(doc.file, doc.sessionId))
    } catch { throw { code: 'UNKNOWN_SAVE' } }
    if (rules && fresh.revision > doc.revision && sameRules(fresh.rules, doc.rules)) {
      return { value: { rules: fresh.rules, revision: fresh.revision }, verified: true }
    }
    if (!rules && fresh.id === doc.file.id && fresh.version !== null && fresh.version !== doc.file.version && fresh.text === doc.text) {
      return { value: fresh, verified: true }
    }
    if (rules ? fresh.revision !== doc.revision : fresh.version !== doc.file.version) {
      throw { code: rules ? 'STALE_RULES' : 'STALE_VERSION' }
    }
    throw { code: 'UNKNOWN_SAVE' }
  }
}

export function singleFlight() {
  let pending = false
  return async task => {
    if (pending) return
    pending = true
    try { return await task() } finally { pending = false }
  }
}
