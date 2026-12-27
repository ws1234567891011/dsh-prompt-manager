import { currentProject, filterProjects, pathKey, projectGroups } from './model.js'

// No project probe is needed to render the local session. Keep the saved draft and current project first.
export function projectBatches(index, cwd, active, currentWorkspaceId) {
  const current = currentProject(index, cwd, currentWorkspaceId)?.workspaceId
  const priority = id => id === active || id === current ? 0 : 1
  const ordered = [...new Set(index.map(item => item.workspaceId))].sort((a, b) => priority(a) - priority(b))
  const batches = []
  for (let i = 0; i < ordered.length;) {
    const batch = ordered.slice(i, i + (i ? 16 : 4))
    batches.push(batch); i += batch.length
  }
  return batches
}

export async function fetchBatch(call, workspaceIds) {
  try { return (await call('projectBatch', { workspaceIds })).workspaces }
  catch { return workspaceIds.map(workspaceId => ({ workspaceId, projectIssue: 'unavailable', files: [] })) }
}

// A late search error may invalidate only the entries that were actually searched.
export function invalidateProjects(listing, searched, { changedWorkspaceIds = [], unavailableWorkspaceIds = [] }) {
  if (!listing || listing.indexPending) return listing
  const moved = new Set(changedWorkspaceIds), offline = new Set(unavailableWorkspaceIds)
  const rows = []
  for (const item of listing.workspaces) {
    const { workspaceId } = item, old = searched.get(workspaceId)
    if (!old || old.path !== item.path || old.scopeKey !== item.scopeKey || item.scopeChanged) continue
    if (moved.has(workspaceId)) rows.push({ workspaceId, scopeChanged: true })
    else if (offline.has(workspaceId)) rows.push({ workspaceId, scopeUnavailable: true })
  }
  return rows.length ? applyGroups(listing, rows) : listing
}

export function applyGroups(listing, rows) {
  const results = new Map(rows.map(item => [item.workspaceId, item]))
  const workspaces = listing.workspaces.map(item => {
    const row = results.get(item.workspaceId)
    if (!row) return item
    // A removed/moved project needs a new index, not a retry under its old label.
    const changed = item.scopeChanged || row.scopeChanged || (item.path && row.path && item.path !== row.path) ||
      (item.scopeKey && row.scopeKey && item.scopeKey !== row.scopeKey)
    if (changed || row.scopeUnavailable || row.projectIssue || !row.path) {
      return { ...item, files: [], projectRoot: null, pending: false, projectIssue: 'unavailable',
        ...(changed ? { scopeChanged: true } : row.scopeUnavailable && { scopeUnavailable: true }) }
    }
    return { ...row, scopeKey: row.scopeKey ?? item.scopeKey, pending: false, files: row.files.map(file => {
      const recent = listing.recent?.get(pathKey(file.path))
      return recent && file.status !== 'unavailable' ? { ...file, ...recent } : file
    }) }
  })
  return { ...listing, workspaces }
}

export function visibleGroups(groups, query, status, sort, drafts) {
  const visible = filterProjects(groups, query, false).flatMap(group => {
    if (status === 'all') return [group]
    if (status === 'unavailable' && (group.projectIssue || group.retry)) return [group]
    const files = group.files.filter(file => status === 'dirty' ? drafts.has(pathKey(file.path)) : file.status === status)
    return files.length ? [{ ...group, files }] : []
  })
  return visible.sort((a, b) => Number(b.current) - Number(a.current) || (sort === 'count' ? b.count - a.count : 0) ||
    (a.title || a.path).localeCompare(b.title || b.path) || a.path.localeCompare(b.path))
}

export function sharedBy(listing, file) {
  if (file?.scope !== 'project') return []
  const key = pathKey(file.path)
  return projectGroups(listing).filter(group => group.files.some(f => pathKey(f.path) === key))
}
