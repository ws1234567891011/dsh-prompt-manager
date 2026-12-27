import { sameDraft, sameEntry } from './drafts.js'
import { changed, fileDoc, rulesDoc } from './model.js'

function stale() { throw { code: 'STALE_PROPOSAL' } }

// Reuse the owner-only reads. Fetch the token last: the host rechecks it after
// file I/O, and verifies the revision for a rules proposal.
export async function reviewProposal(shelf, sessionId, info, call) {
  const { token, kind, fileId } = info
  if (!sessionId || !token || !['file', 'rules'].includes(kind)) stale()
  async function read() {
    const listing = await call('list', { sessionId })
    const current = listing.suggestion
    if (current?.token !== token || current.kind !== kind || current.fileId !== fileId) stale()
    const value = await call('suggestion', { sessionId, token })
    if (value?.kind !== kind) stale()
    if (kind === 'rules') {
      if (value.draft?.revision !== listing.revision) stale()
      return { ...rulesDoc(value.draft), base: listing.rules }
    }
    const file = value.file
    const entry = listing.files.find(item => item.id === fileId)
    if (!entry || entry.workspaceId !== undefined || !file || !sameEntry(entry, file) ||
        entry.status !== file.status || !['exists', 'missing'].includes(file.status) || typeof value.text !== 'string') stale()
    return { ...fileDoc(file, sessionId), text: value.text, editing: true }
  }

  const preview = await read()
  const previous = shelf.get(preview)
  const merge = previous && shelf.paused(previous)?.state
  let started = false
  async function recheck() {
    if (started) stale()
    started = true
    const next = await read()
    if (!sameDraft(preview, next) || (kind === 'file' && !sameEntry(preview.file, next.file))) stale()

    // The page runs this step only if it still owns the request. Never retire
    // a draft or a manual edit while the confirmation read is in flight.
    return () => {
      if (shelf.get(preview) !== previous || (previous && shelf.paused(previous)?.state !== merge)) {
        throw { code: 'proposalDraftChanged' }
      }
      if (previous) shelf.finish(previous)
      return { ...next, proposal: token, proposedIn: sessionId }
    }
  }
  return { preview, previous, recheck: changed(preview) ? recheck : null }
}
