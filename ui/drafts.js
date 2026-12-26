import { changed, pathKey } from './model.js'

export const MAX_DRAFTS = 8
export const draftKey = doc => doc.kind === 'rules' ? 'rules' : pathKey(doc.file.path)
export const positionKey = doc => doc?.kind === 'rules' ? `rules:${doc.selected}` : doc && draftKey(doc)

// One shelf per mounted plugin, never persisted or shared between windows.
export function createDrafts() {
  const entries = new Map(), positions = new Map(), merges = new Map()
  function forget(doc) {
    const key = draftKey(doc)
    if (entries.get(key) !== doc) return false
    entries.delete(key); merges.delete(key)
    if (key === 'rules') {
      for (const name of positions.keys()) if (name.startsWith('rules:')) positions.delete(name)
    } else positions.delete(key)
    return true
  }
  return {
    entries, positions, forget,
    // Retain the exact comparison snapshot, never replay hunk indexes on a new version.
    pause(doc, latest, state) {
      const key = draftKey(doc)
      if (doc.kind === 'file' && entries.get(key) === doc) merges.set(key, { doc, latest, state })
    },
    paused(doc) {
      if (doc.kind !== 'file') return null
      const saved = merges.get(draftKey(doc))
      if (!saved || saved.doc.text !== doc.text || saved.doc.file.version !== doc.file.version ||
          saved.doc.file.text !== doc.file.text) return null
      // Preserve the saved version and bytes but retain only the newly authorized entry.
      const { id, scope, path, directory, workspaceId, workspaceTitle } = doc.file
      return { latest: { ...saved.latest, id, scope, path, directory, workspaceId, workspaceTitle }, state: saved.state }
    },
    finish(doc) { merges.delete(draftKey(doc)) },
    get: doc => entries.get(draftKey(doc)),
    last: () => Array.from(entries.values()).at(-1),
    track(doc) {
      const key = draftKey(doc)
      if (!changed(doc)) {
        if (entries.has(key)) forget(entries.get(key))
        return true
      }
      if (entries.size >= MAX_DRAFTS && !entries.has(key)) return false
      entries.delete(key); entries.set(key, doc)
      return true
    },
    remember(doc, element) {
      if (!doc || element.id !== 'dpm-text') return
      const key = positionKey(doc)
      positions.delete(key)
      positions.set(key, { start: element.selectionStart, end: element.selectionEnd, top: element.scrollTop })
      if (positions.size > 256) positions.delete(positions.keys().next().value)
    },
    clear() { entries.clear(); positions.clear(); merges.clear() },
  }
}

// A fresh authorised read supplies the entry ID; never substitute its version for a stale baseline.
export function viaEntry(draft, file, sessionId) {
  if (pathKey(draft.file.path) !== pathKey(file.path)) throw { code: 'INVALID_FILE' }
  const { id, scope, path, directory, workspaceId, workspaceTitle } = file
  return { ...draft, sessionId, file: { ...draft.file, id, scope, path, directory, workspaceId, workspaceTitle } }
}

export function guardDrafts(shelf, event) {
  if (!shelf.entries.size) return
  event.preventDefault(); event.returnValue = ''
}

export function restoreIssue(doc, latest) {
  if (doc.kind === 'rules') return doc.revision === latest.revision ? null : 'STALE_RULES'
  if (draftKey(doc) !== pathKey(latest.path) || doc.file.id !== latest.id || doc.file.workspaceId !== latest.workspaceId) return 'INVALID_FILE'
  return doc.file.version === latest.version && doc.file.text === latest.text ? null : 'STALE_VERSION'
}
