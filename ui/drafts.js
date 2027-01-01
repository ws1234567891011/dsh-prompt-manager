import { exactRules, validRuleSnapshot } from '../lib/shared.js'
import { changed, fileDoc, fileEndpoint, fileTarget, pathKey, rulesDoc } from './model.js'
import { portableEntry } from './project-state.js'
import { matchesEntry, ruleSnapshot, sameEntry, sameVersion, validFileSnapshot } from './snapshots.js'
import { fileSelector } from './read-retry.js'
export { canResumeEntry } from './read-retry.js'

export const MAX_DRAFTS = 8
export const draftKey = doc => doc.kind === 'rules' ? 'rules' : pathKey(doc.file.path)
export const positionKey = doc => doc?.kind === 'rules' ? `rules:${doc.selected}` : doc && draftKey(doc)

export function sameDraft(a, b) {
  if (a.kind !== b.kind || a.proposal !== b.proposal || a.proposedIn !== b.proposedIn) return false
  if (a.kind === 'rules') return a.revision === b.revision && exactRules(a.base, b.base) && exactRules(a.rules, b.rules)
  return a.text === b.text && sameVersion(a.file, b.file)
}

// Never keep the session's file list, working directory or suggestion in a rules comparison.
export async function readComparison(doc, sessionId, call) {
  if (sessionId === undefined) throw { code: 'SESSION_UNAVAILABLE' }
  if (doc.kind === 'rules') {
    const value = await call('list', { sessionId })
    if (!validRuleSnapshot(value) || (value.revision === doc.revision && !exactRules(value.rules, doc.base))) {
      throw { code: 'SNAPSHOT_INVALID' }
    }
    if (value.revision < doc.revision) throw { code: 'STORAGE_FAILED' }
    return ruleSnapshot(value)
  }
  const file = doc.file
  if (!file.workspaceId && file.scope === 'project' && doc.sessionId !== sessionId) throw { code: 'sessionChanged' }
  const value = await call(fileEndpoint('read', file), fileTarget(file, sessionId))
  if (!value || !matchesEntry(file, value)) throw { code: 'INVALID_FILE' }
  if (!validFileSnapshot(value) || (typeof file.text === 'string' && value.version === file.version && !sameVersion(file, value))) {
    throw { code: 'SNAPSHOT_INVALID' }
  }
  return value
}

// A panel refresh is not a remount: a clean document is a selection too.
// Only a new mount (no argument) may pick the most recently edited draft.
export function listingTarget(shelf, listing, active = shelf.last()) {
  if (active?.file) return shelf.get(active) ?? active
  return shelf.entries.get('rules') ?? rulesDoc(listing, active?.selected)
}

// A restored draft can predate this session. Bind it before reuse creates
// its undo point, never while deciding whether a refresh can keep that point.
export function forReuse(doc, sessionId) {
  if (doc?.kind !== 'file' || sessionId === undefined || doc.sessionId === sessionId) return doc
  return portableEntry(doc.file) ? { ...doc, sessionId } : doc
}

// Undo is bound to the exact object in the reuse editor. A metadata refresh
// must not replace it, even when reuse brought the text back to its baseline.
export function keepReuse(mode, doc, next) {
  return mode === 'reuse' && !!doc?.file && !!next.file && doc.editing && next.editing &&
    doc.sessionId === next.sessionId && sameEntry(doc.file, next.file) && sameDraft(doc, next)
}

// A successful read is not permission to remount the editor that owns the
// only copy of a draft. Never attach old text to the newly read version.
export function reuseReadGuard(mode, doc, next, onlyUndo, intent) {
  if (!onlyUndo || mode !== 'reuse' || intent === 'leaveReuse' || !doc?.file || !next.file ||
      doc.sessionId !== next.sessionId || draftKey(doc) !== draftKey(next)) return null
  if (!sameVersion(doc.file, next.file)) return 'reuseVersionChanged'
  if (!sameEntry(doc.file, next.file)) return 'reuseOpenUndo'
  if (!keepReuse(mode, doc, next)) return 'reuseVersionChanged'
  return intent === 'refresh' ? null : 'reuseOpenUndo'
}

// A tab click is not consent to discard the only copy of the former draft.
export function reuseExitPlan(tab, onlyUndo, versionChanged, explicitReturn) {
  if (tab === 'reuse' || !onlyUndo) return 'switch'
  if (!explicitReturn || tab !== 'edit') return 'protect'
  return versionChanged ? 'reload' : 'switch'
}

// Opening another file is transactional. Read and verify its entry before
// switching editors; a read failure is never a conflict on the old draft.
export async function openEntry(shelf, file, sessionId, call) {
  const entry = fileSelector(file)
  const value = await readComparison({ kind: 'file', file: entry, sessionId }, sessionId, call)
  const draft = shelf.get({ file: value })
  if (draft && draft.file.version === value.version && !sameVersion(draft.file, value)) throw { code: 'SNAPSHOT_INVALID' }
  const next = draft ? viaEntry(draft, value, sessionId) : fileDoc(value, sessionId)
  return { value, next, issue: draft ? shelf.issue(next, value) : null }
}

// A clean merge retires the draft just like a discard. Never present an old
// comparison as current if another editor saved while the user was choosing.
export async function reloadComparison(doc, compared, sessionId, call, keepResult = false) {
  const fresh = await readComparison(doc, sessionId, call)
  if (doc.kind === 'rules' && fresh.revision < compared.revision) throw { code: 'STORAGE_FAILED' }
  const rules = doc.kind === 'rules'
  const sameId = rules ? fresh.revision === compared.revision : fresh.version === compared.version
  const identical = rules ? exactRules(fresh.rules, compared.rules) : sameVersion(fresh, compared)
  if (sameId && !identical) throw { code: 'SNAPSHOT_INVALID' }
  if (keepResult && !sameId) throw { code: 'mergeAdvanced' }
  return { fresh, next: doc.kind === 'rules' ? rulesDoc(fresh, doc.selected) : fileDoc(fresh, sessionId) }
}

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
  function paused(doc, comparison) {
    const saved = merges.get(draftKey(doc))
    if (!saved || !sameDraft(saved.doc, doc)) return null
    const { latest, state } = saved
    if (doc.kind === 'rules') {
      if (comparison && (latest.revision !== comparison.revision || !exactRules(latest.rules, comparison.rules))) return null
      return { latest, state }
    }
    if (comparison && (!sameEntry(doc.file, comparison) || !sameVersion(latest, comparison))) return null
    // Preserve the original version and bytes but use only the newly authorized entry.
    const { id, scope, path, directory, workspaceId, workspaceTitle } = doc.file
    return { latest: { ...latest, id, scope, path, directory, workspaceId, workspaceTitle }, state }
  }
  return {
    entries, positions, forget, paused,
    // Retain the exact comparison snapshot, never replay hunk indexes on a new version.
    pause(doc, latest, state) {
      const key = draftKey(doc)
      if (entries.get(key) !== doc) return
      // File plans preserve a possibly timed-out diff. Rule plans are deterministic;
      // rebuild them on resume to avoid retaining a closure over a previous session.
      if (doc.kind === 'rules') merges.set(key, { doc, latest: ruleSnapshot(latest), state: { choices: state.choices } })
      else if (sameEntry(doc.file, latest)) merges.set(key, { doc, latest, state })
    },
    issue(doc, fresh) {
      if (doc.kind === 'file' && !sameEntry(doc.file, fresh)) return 'INVALID_FILE'
      if (!paused(doc)) return restoreIssue(doc, fresh)
      return paused(doc, fresh) ? null : 'mergeAdvanced'
    },
    finish(doc) {
      const key = draftKey(doc)
      if (entries.get(key) === doc) merges.delete(key)
    },
    get: doc => entries.get(draftKey(doc)),
    last: () => Array.from(entries.values()).at(-1),
    track(doc) {
      const key = draftKey(doc)
      if (!changed(doc)) {
        if (entries.has(key)) forget(entries.get(key))
        return true
      }
      if (entries.size >= MAX_DRAFTS && !entries.has(key)) return false
      if (merges.has(key) && !sameDraft(merges.get(key).doc, doc)) merges.delete(key)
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
  if (doc.kind === 'rules') return doc.revision === latest.revision && exactRules(doc.base, latest.rules) ? null : 'STALE_RULES'
  if (draftKey(doc) !== pathKey(latest.path) || doc.file.id !== latest.id || doc.file.workspaceId !== latest.workspaceId) return 'INVALID_FILE'
  return sameVersion(doc.file, latest) ? null : 'STALE_VERSION'
}
