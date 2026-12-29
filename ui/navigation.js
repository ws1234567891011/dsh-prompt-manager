import { currentProject, filterProjects, pathKey, projectGroups } from './model.js'
export { applyGroups, beginGroups, invalidateProjects, projectIndex } from './project-state.js'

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

export function visibleGroups(groups, query, status, sort, drafts) {
  const visible = filterProjects(groups, query, false).flatMap(group => {
    if (status === 'all') return [group]
    const files = group.files.filter(file => status === 'dirty' ? drafts.has(pathKey(file.path)) : file.status === status)
    // A failed registration may still expose readable files via the current
    // session. Keep the retry action, not those files, in the unavailable view.
    const retry = status === 'unavailable' && (group.projectIssue || group.retry)
    return files.length || retry ? [{ ...group, files }] : []
  })
  return visible.sort((a, b) => Number(b.current) - Number(a.current) || (sort === 'count' ? b.count - a.count : 0) ||
    (a.title || a.path).localeCompare(b.title || b.path) || a.path.localeCompare(b.path))
}

export function sharedBy(listing, file) {
  if (file?.scope !== 'project') return []
  const key = pathKey(file.path)
  return projectGroups(listing).filter(group => group.files.some(f => pathKey(f.path) === key))
}
