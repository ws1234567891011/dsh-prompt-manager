import { changed, targetEntry, updateFileStatus } from './model.js'
import { matchesEntry, portableEntry } from './project-state.js'

export const fileSelector = file => file.workspaceId && !file.scope ? { ...file, scope: 'project' } : file
export const targetsDoc = (doc, file) => !!doc?.file && !!file && matchesEntry(fileSelector(file), fileSelector(doc.file))
const revoked = group => !group?.path || group.scopeChanged || group.scopeUnavailable || group.projectIssue

// Session changes and full refreshes cancel the whole request separately.
// An individual search or probe can revoke just one registration in between.
export function bindFileRead(file, listing) {
  if (!file.workspaceId) return () => {}
  const { group: start, entry: original } = targetEntry(file, listing)
  const indexing = !!listing?.indexPending
  return (value, current) => {
    // Refresh can outrun the index; search results can outrun the first batch.
    if (indexing && current?.indexPending) return
    const { group, entry } = targetEntry(file, current)
    if (revoked(group) || current.registryError || (!indexing && revoked(start)) ||
        (start && (start.path !== group.path || start.scopeKey !== group.scopeKey || start.scopeGeneration !== group.scopeGeneration)) ||
        start?.invalidated !== group.invalidated || start?.retryOrder !== group.retryOrder ||
        (original && !matchesEntry(original, value)) || (entry ? !matchesEntry(entry, value) : original || !group.pending)) {
      throw { code: 'workspaceChanged' }
    }
  }
}

// A confirmed write stays successful. A later revocation or retry invalidates
// its authority to update the *listing*, including shared aliases, not the receipt.
export function updateSavedStatus(listing, value, stamp) {
  if (!stamp?.entry || !matchesEntry(stamp.entry, value)) return listing
  const { group, entry } = targetEntry(value, listing)
  if (!entry || !matchesEntry(entry, value) || entry.status === 'unavailable' || listing.projectIssue !== stamp.context) return listing
  if (value.workspaceId && (revoked(group) || group.pending || group.path !== stamp.directory || group.scopeKey !== stamp.scope ||
      group.scopeGeneration !== stamp.generation || group.invalidated !== stamp.invalidated || group.retryOrder !== stamp.retry)) return listing
  return updateFileStatus(listing, value)
}

// The failed target is not necessarily the current editor. Never fall through
// to a different registration of the same file or retry a rejected selector.
export function retryScope(file, listing, code) {
  if (!file || !listing || code === 'INVALID_FILE') return 'refresh'
  const { group, entry } = targetEntry(file, listing)
  if (file.workspaceId) {
    if (group?.scopeChanged || listing.registryError) return 'refresh'
    if (group?.pending || (!group && listing.indexPending)) return 'wait'
    if (group?.scopeUnavailable || group?.projectIssue) return 'project'
  } else if (file.scope === 'project' && listing.projectIssue) return 'refresh'
  return entry && matchesEntry(fileSelector(file), entry) ? 'file' : 'refresh'
}

export function keepReadError(doc, error, accepted) {
  return targetsDoc(doc, error?.file) && !targetsDoc(doc, accepted) ? error : null
}

// A failure to open B cannot settle a failed verification of A. Keep at most
// one outstanding check of the editor and one unrelated request, not a log.
export function readErrors(doc, previous, request, accepted) {
  const active = keepReadError(doc, previous.active, accepted)
  const other = previous.request?.file
  const pending = other && !targetsDoc(doc, other) && !targetsDoc({ file: accepted }, other) ? previous.request : null
  // A comparison, panel or proposal error is transient, not another file to retry.
  if (request && !request.file) return { active, request: pending, operation: request }
  if (request?.verify || request?.refresh || targetsDoc(doc, request?.file)) return { active: request, request: pending }
  return { active, request: request ?? pending }
}

// Finishing or cancelling a merge changes the view, not the document. Only
// a fresh, accepted snapshot settles its read; changing entries starts over.
export function shownReadErrors(current, next, previous, { accepted, reset } = {}) {
  if (reset || !current || current.kind !== next.kind) return {}
  // A restored global/registered draft can still carry its original session
  // until it is reloaded or saved. A real session switch resets the whole page.
  if (next.file && (!targetsDoc(current, next.file) ||
      (current.sessionId !== next.sessionId && !portableEntry(next.file)))) return {}
  return readErrors(next, previous, null, accepted)
}

export function deferredRead(doc, active) {
  return keepReadError(doc, active) ?? { file: doc.file, deferred: true, code: 'readPending' }
}

export function canResumeEntry(doc, file, error) {
  return targetsDoc(doc, file) && !keepReadError(doc, error) &&
    doc.file.status === file.status && doc.file.size === file.size
}

export function fileReadPlan(doc, file, error, search) {
  if (search || !targetsDoc(doc, file)) return { action: 'open', file, search }
  if (canResumeEntry(doc, file, error)) return { action: 'resume' }
  return changed(doc) ? { action: 'verify', doc } : { action: 'refresh', file: doc.file }
}

const readReason = code => code === 'STALE_VERSION' ? 'readChanged' : code

export function retryReadPlan(doc, error) {
  if (!error?.file || ((error.verify || error.refresh || error.deferred) && !targetsDoc(doc, error.file))) return null
  // The failure is historical. The user may since have edited or undone a reuse.
  const label = error.deferred ? 'notVerified' : error.verify ? 'verifyFailed' : error.refresh ? 'refreshFailed' : 'openFailed'
  return { ...fileReadPlan(doc, error.file, error, error.search), label, reason: readReason(error.code) }
}

// A directory probe can invalidate the current editor without an explicit
// read failure. Offer recovery there as well, even if the list is hidden.
export function readRecovery(doc, listing, issue, failure) {
  const plan = retryReadPlan(doc, failure)
  if (!plan && (!doc?.file || !issue || issue === 'sessionChanged')) return null
  const file = plan ? failure.file : doc.file
  const { group, entry } = targetEntry(file, listing)
  const scope = retryScope(file, listing, plan ? failure.code : undefined)
  const retry = plan ?? fileReadPlan(doc, file, { file })
  const reason = readReason(failure?.deferred && issue && scope !== 'file' ? issue
    : plan?.reason ?? (scope === 'file' ? entry.reason || 'IO_ERROR' : issue))
  const label = plan?.label ?? 'entryUnavailable'
  const action = scope === 'file' ? { open: 'retryOpen', refresh: 'retryRefresh', verify: 'retryVerify' }[retry.action]
    : { refresh: 'refreshPanel', project: 'retryProject', wait: 'loading' }[scope]
  const project = file.workspaceId && (file.workspaceTitle || group?.title || group?.path || file.workspaceId)
  return { retry, scope, action, label, reason, file, project }
}
