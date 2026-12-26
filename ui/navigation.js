import { filterProjects, pathKey, projectGroups } from './model.js'

// No project probe is needed to render the local session. Keep the saved draft and current project first.
export function projectBatches(index, cwd, active) {
  const priority = item => item.workspaceId === active || (cwd && pathKey(cwd) === pathKey(item.path)) ? 0 : 1
  const ordered = index.slice().sort((a, b) => priority(a) - priority(b))
  const batches = []
  for (let i = 0; i < ordered.length;) {
    const batch = ordered.slice(i, i + (i ? 16 : 4))
    batches.push(batch.map(item => item.workspaceId)); i += batch.length
  }
  return batches
}

export async function fetchBatch(call, workspaceIds) {
  try { return (await call('projectBatch', { workspaceIds })).workspaces }
  catch { return workspaceIds.map(workspaceId => ({ workspaceId, projectIssue: 'unavailable', files: [] })) }
}

export function applyGroups(listing, rows) {
  const results = new Map(rows.map(item => [item.workspaceId, item]))
  const workspaces = listing.workspaces.map(item => {
    const row = results.get(item.workspaceId)
    if (!row) return item
    if (row.projectIssue || item.path !== row.path) return { ...item, files: [], pending: false, projectIssue: 'unavailable' }
    return { ...row, pending: false, files: row.files.map(file => {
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
