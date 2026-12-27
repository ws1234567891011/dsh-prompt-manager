import { z } from 'zod'

const indexInput = z.strictObject({})
const batchInput = z.strictObject({ workspaceIds: z.array(z.string().min(1).max(512)).min(1).max(32) })

function check(signal) {
  if (signal?.aborted) throw Object.assign(new Error('Cancelled'), { code: 'CANCELLED' })
}

function parse(schema, input, signal) {
  check(signal)
  const result = schema.safeParse(input)
  if (!result.success) throw Object.assign(new Error('Invalid request'), { code: 'INVALID_REQUEST' })
  return result.data
}

function unavailable(workspaceId, info, issue) {
  return { workspaceId, title: info?.title ?? '', path: info?.path ?? '',
    projectRoot: null, projectIssue: 'unavailable', files: [], ...(issue && { [issue]: true }) }
}

function changedScope(info, row) {
  return !info || !row || row.scopeChanged || row.workspaceId !== info.workspaceId ||
    (info.path && row.path && info.path !== row.path) || (info.scopeKey && row.scopeKey && info.scopeKey !== row.scopeKey)
}

// Owner RPC only. The index is cheap and contains neither candidates nor session information.
export function projectEndpoints(files) {
  async function snapshot(ids, signal) {
    const entries = await files.indexProjects(ids)
    check(signal)
    return entries.map(({ workspaceId, title, path, scopeKey }) =>
      ({ workspaceId, title, path, ...(scopeKey && { scopeKey }) }))
  }

  async function projectIndex(input, signal) {
    parse(indexInput, input, signal)
    return { workspaces: await snapshot(undefined, signal) }
  }

  async function projectBatch(input, signal) {
    const { workspaceIds } = parse(batchInput, input, signal)
    const ids = [...new Set(workspaceIds)]
    const index = await snapshot(ids, signal)
    const registered = new Map(index.map(item => [item.workspaceId, item]))
    const workspaces = new Array(ids.length)
    let next = 0
    async function worker() {
      while (next < ids.length) {
        check(signal)
        const position = next++
        const workspaceId = ids[position]
        const info = registered.get(workspaceId)
        if (info?.path) {
          try {
            const group = await files.describeProject(workspaceId, signal)
            if (changedScope(info, group)) {
              workspaces[position] = unavailable(workspaceId, info, 'scopeChanged')
              continue
            }
            if (!group.path || group.scopeUnavailable) {
              workspaces[position] = unavailable(workspaceId, info, 'scopeUnavailable')
              continue
            }
            if (group.path === info.path && !group.projectIssue) {
              workspaces[position] = info.scopeKey ? { ...group, scopeKey: info.scopeKey } : group
              continue
            }
          } catch {
            check(signal)
          }
        }
        workspaces[position] = unavailable(workspaceId, info, !info ? 'scopeChanged' : !info.path && 'scopeUnavailable')
      }
    }
    await Promise.all(Array.from({ length: Math.min(ids.length, 4) }, worker))
    check(signal)
    // An early worker's project may move while a slower sibling is still running.
    const latest = new Map((await snapshot(ids, signal)).map(item => [item.workspaceId, item]))
    for (const [i, id] of ids.entries()) {
      const info = registered.get(id), current = latest.get(id)
      if (workspaces[i].scopeChanged || changedScope(info, current)) workspaces[i] = unavailable(id, info, 'scopeChanged')
      else if (!current.path) workspaces[i] = unavailable(id, info, 'scopeUnavailable')
    }
    return { workspaces }
  }

  return { projectIndex, projectBatch }
}
