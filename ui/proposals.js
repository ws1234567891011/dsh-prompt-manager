import { exactRules, validRuleSnapshot } from '../lib/shared.js'
import { MAX_FILE_BYTES } from '../lib/format.js'
import { MAX_DRAFTS, sameDraft } from './drafts.js'
import { validEntries } from './project-state.js'
import { matchesEntry, sameVersion, validFileSnapshot } from './snapshots.js'
import { fileInsights } from './insights.js'
import { changed, fileDoc, rulesDoc } from './model.js'
import { undoReuse } from './reuse.js'

function stale() { throw { code: 'STALE_PROPOSAL' } }

// Returning to the baseline removes the dirty draft from the shelf. Its only
// remaining copy may be the undo point of the currently mounted reuse editor.
export function onlyReuseUndo(doc, change) {
  return !!doc?.file && !changed(doc) && changed(undoReuse(doc, change))
}

// A registered alias at the same path cannot authorize a session suggestion.
function localEntry(listing, file) {
  if (!file || !validEntries(listing?.files) || (file.scope === 'project' && listing.projectIssue)) return
  return listing.files.find(entry => matchesEntry(entry, file))
}

// Recheck after delivery of the full snapshot, not just before its transfer.
// Measure from dispatch, so network delay or a suspended page cannot extend
// the host's remaining lifetime. Do not compare clocks across machines.
async function confirmDelivery(call, sessionId, token) {
  const start = performance.now(), wall = Date.now()
  const receipt = await call('confirmSuggestion', { sessionId, token })
  const ttl = receipt?.remainingMs
  if (receipt?.token !== token || !Number.isSafeInteger(ttl) || ttl < 1 || ttl > 1_800_000) stale()
  return () => {
    if (Math.max(performance.now() - start, Date.now() - wall) >= ttl) stale()
  }
}

export async function reviewProposal(shelf, sessionId, info, call) {
  const { token, kind, fileId } = info ?? {}
  if (!sessionId || !token || !['file', 'rules'].includes(kind)) stale()
  function checkToken(listing) {
    const current = listing?.suggestion
    if (current?.token !== token || current.kind !== kind || current.fileId !== fileId) stale()
  }
  async function read() {
    const listing = await call('list', { sessionId })
    checkToken(listing)
    const value = await call('suggestion', { sessionId, token })
    if (value?.kind !== kind) stale()
    if (kind === 'rules') {
      if (!validRuleSnapshot(listing) || !validRuleSnapshot(value.draft) || value.draft.revision !== listing.revision) stale()
      return { ...rulesDoc(value.draft), base: listing.rules }
    }
    const file = value.file
    const entry = localEntry(listing, file)
    if (entry?.id === fileId && entry.status === 'unavailable') throw { code: 'proposalUnavailable' }
    if (!entry || entry.id !== fileId || entry.status !== file.status || entry.size !== file.size || !validFileSnapshot(file) ||
        typeof value.text !== 'string' || value.text.length > MAX_FILE_BYTES || value.text.includes('\r') ||
        fileInsights(file.format, value.text).problem) stale()
    return { ...fileDoc(file, sessionId), text: value.text, editing: true }
  }

  const preview = await read()
  const previous = shelf.get(preview)
  if (kind === 'rules' && previous && (preview.revision < previous.revision ||
      (preview.revision === previous.revision && !exactRules(preview.base, previous.base)))) stale()
  if (kind === 'file' && previous && previous.file.version === preview.file.version && !sameVersion(previous.file, preview.file)) stale()
  const merge = previous && shelf.paused(previous)?.state
  function guard(reuseUndo) {
    if (reuseUndo) throw { code: 'proposalReuseUndo' }
    if (shelf.get(preview) !== previous || (previous && shelf.paused(previous)?.state !== merge)) {
      throw { code: 'proposalDraftChanged' }
    }
  }
  let started = false
  async function recheck(reuseUndo) {
    if (started) stale()
    started = true
    guard(reuseUndo)
    const next = await read()
    if (!sameDraft(preview, next) || (kind === 'file' && !matchesEntry(preview.file, next.file))) stale()
    const checkLifetime = await confirmDelivery(call, sessionId, token)

    // The page checks its request ticket, then supplies both live values. An
    // explicit null/undefined directory is a lost panel, not legacy take().
    let taken = false
    return function take(panel, currentUndo) {
      if (taken) stale()
      taken = true
      guard(currentUndo)
      if (!previous && shelf.entries.size >= MAX_DRAFTS) throw { code: 'DRAFT_LIMIT' }
      if (arguments.length) {
        if (kind === 'file' && !localEntry(panel, next.file)) throw { code: 'INVALID_FILE' }
        checkToken(panel)
        if (kind === 'rules' && (!validRuleSnapshot(panel) || panel.revision > next.revision ||
            (panel.revision === next.revision && !exactRules(panel.rules, next.base)))) stale()
      }
      checkLifetime()
      if (previous) shelf.finish(previous)
      return { ...next, proposal: token, proposedIn: sessionId }
    }
  }
  return { preview, previous, recheck: changed(preview) ? recheck : null }
}
