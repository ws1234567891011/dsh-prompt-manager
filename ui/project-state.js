import { MAX_FILE_BYTES } from '../lib/format.js'

export const pathKey = path => /^[a-z]:[\\/]/i.test(path) ? path.replaceAll('\\', '/').toLowerCase() : path

export const nonempty = value => typeof value === 'string' && value.length > 0 && !value.includes('\0')
export const validWorkspaceId = id => nonempty(id) && id.length <= 512
const validInfo = row => validWorkspaceId(row?.workspaceId) &&
  (row.title == null || typeof row.title === 'string') && (row.path === '' || nonempty(row.path)) &&
  (row.scopeKey == null || nonempty(row.scopeKey))

// An incomplete index must not look like a deliberate removal of a selection.
// Validate before queuing the React updater, where populate's catch cannot run.
export function projectIndex(rows, scopeGeneration) {
  if (!Array.isArray(rows)) throw { code: 'registryError' }
  const index = new Map()
  for (const row of rows) {
    if (!validInfo(row) || index.has(row.workspaceId)) throw { code: 'registryError' }
    const { workspaceId, title, path, scopeKey } = row
    index.set(workspaceId, { workspaceId, title, path, scopeKey, scopeGeneration, files: [], pending: true })
  }
  return [...index.values()]
}

// The panel's local list has both global and session files; a registered
// project's batch may contain only files belonging to that project.
export function validEntries(files, workspaceId) {
  if (!Array.isArray(files) || (workspaceId !== undefined && !validWorkspaceId(workspaceId))) return false
  const ids = new Set(), paths = new Set()
  for (const file of files) {
    if (!file || file.workspaceId !== workspaceId || (file.scope !== 'project' && (workspaceId || file.scope !== 'global')) ||
        !nonempty(file.id) || (file.workspaceTitle != null && typeof file.workspaceTitle !== 'string') ||
        !nonempty(file.path) || !nonempty(file.directory) || !nonempty(file.name) ||
        ids.has(file.id) || paths.has(pathKey(file.path))) return false
    if (file.status === 'exists') {
      if (!Number.isSafeInteger(file.size) || file.size < 0 || file.size > MAX_FILE_BYTES) return false
    } else if (!['missing', 'unavailable'].includes(file.status) || file.size !== undefined) return false
    if (file.reason != null && !nonempty(file.reason)) return false
    ids.add(file.id); paths.add(pathKey(file.path))
  }
  return true
}

// Requests are unique objects allocated by the caller before dispatch. The
// order and all other bookkeeping belong to the current listing, not a ref
// mutated by a React updater. A refresh starts with an empty listing.
export function beginGroups(listing, request) {
  if (!listing || listing.indexPending) return listing
  const ids = new Set(request.workspaceIds)
  const order = (listing.projectOrder ?? 0) + 1
  const probe = { request, order }
  const workspaces = listing.workspaces.map(item => {
    if (!ids.has(item.workspaceId) || item.scopeChanged || (item.scopeUnavailable && !request.retry)) return item
    return { ...item, pending: true, probe, ...(request.retry && { retryOrder: order }) }
  })
  return { ...listing, projectOrder: order, workspaces }
}

function failed(item, moved, offline) {
  // Retain the old directory for identification. Revoke any outstanding probe
  // and keep a fence for reviews opened before a disconnect, even on recovery.
  const result = { ...item, probe: undefined, pending: false, files: [], projectRoot: null, projectIssue: 'unavailable' }
  if (moved || offline) result.invalidated = {}
  if (moved) {
    result.scopeChanged = true
    delete result.scopeUnavailable
  } else if (offline) result.scopeUnavailable = true
  return result
}

export function invalidateProjects(listing, searched, { changedWorkspaceIds = [], unavailableWorkspaceIds = [] }) {
  if (!listing || listing.indexPending) return listing
  const moved = new Set(changedWorkspaceIds), offline = new Set(unavailableWorkspaceIds)
  let changed = false
  const workspaces = listing.workspaces.map(item => {
    const { workspaceId } = item, old = searched.get(workspaceId)
    if (!old || item.scopeChanged || (!moved.has(workspaceId) && !offline.has(workspaceId)) ||
        old.path !== item.path || old.scopeKey !== item.scopeKey || old.scopeGeneration !== item.scopeGeneration ||
        old.invalidated !== item.invalidated || old.retryOrder !== item.retryOrder) return item
    changed = true
    return failed(item, moved.has(workspaceId), offline.has(workspaceId))
  })
  return changed ? { ...listing, workspaces, recent: workspaces.some(item => item.probe) ? listing.recent : undefined } : listing
}

export function applyGroups(listing, rows, request) {
  if (!listing || listing.indexPending) return listing
  // A bad or duplicate reply invalidates just its own project. Never pick a
  // winner for an ambiguous ID, or propagate its sizes to a shared ancestor.
  const results = new Map()
  if (Array.isArray(rows)) for (const row of rows) {
    const id = row?.workspaceId
    if (request.workspaceIds.includes(id)) results.set(id, results.has(id) ? null : row)
  }
  const observed = []
  let order
  const workspaces = listing.workspaces.map(item => {
    // A retry or scope failure can overtake just one member of a batch.
    if (!item.probe || item.probe.request !== request) return item
    order = item.probe.order
    const row = results.get(item.workspaceId)
    if (!row) return failed(item)
    if (row.scopeChanged === true || row.scopeUnavailable === true) return failed(item, row.scopeChanged === true, row.scopeUnavailable === true)
    if (!validInfo(row)) return failed(item)
    const moved = (item.path && row.path && item.path !== row.path) || (item.scopeKey && row.scopeKey && item.scopeKey !== row.scopeKey)
    if (moved || row.projectIssue || !row.path || (item.scopeUnavailable && item.scopeKey && !row.scopeKey) ||
        !nonempty(row.projectRoot) || !validEntries(row.files, item.workspaceId)) return failed(item, moved)
    observed.push(...row.files)
    const { workspaceId, title, path, projectRoot, files } = row
    return { workspaceId, title, path, projectRoot, files, pending: false, scopeKey: row.scopeKey ?? item.scopeKey, scopeGeneration: item.scopeGeneration,
      invalidated: item.invalidated, retryOrder: item.retryOrder }
  })
  return order === undefined ? listing : synchronize({ ...listing, workspaces }, observed, order)
}

// Reads and saves are authoritative when confirmed. Probes are ordered by
// dispatch, so a later probe can correct a previous save, never vice versa.
export function updateFileStatus(listing, value) {
  if (!listing || value.status === 'unavailable') return listing
  const order = (listing.projectOrder ?? 0) + 1
  return synchronize({ ...listing, projectOrder: order }, [value], order)
}

function synchronize(listing, observed, order) {
  const updates = new Map()
  for (const { path, status, size } of observed) {
    if (status !== 'exists' && status !== 'missing') continue
    const key = pathKey(path), newer = listing.recent?.get(key)
    updates.set(key, newer?.order > order ? newer : { order, status, size: status === 'exists' ? size : undefined })
  }
  // Remember only public metadata, and only while a late response is possible.
  const recent = listing.workspaces.some(item => item.probe) ? new Map(listing.recent) : undefined
  if (recent) for (const [key, value] of updates) recent.set(key, value)
  function sync(files) {
    if (!files?.length || !updates.size) return files
    let next
    for (const [i, file] of files.entries()) {
      if (file.status === 'unavailable') continue
      const value = updates.get(pathKey(file.path))
      if (!value || (file.status === value.status && file.size === value.size)) continue
      next ??= files.slice()
      next[i] = { ...file, status: value.status, size: value.size }
    }
    return next ?? files
  }
  const workspaces = listing.workspaces.map(item => {
    const files = sync(item.files)
    return files === item.files ? item : { ...item, files }
  })
  return { ...listing, recent, files: sync(listing.files), workspaces }
}
