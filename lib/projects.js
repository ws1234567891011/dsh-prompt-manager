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

// Owner RPC only. The index is cheap and contains neither candidates nor session information.
export function projectEndpoints(files) {
  async function projectIndex(input, signal) {
    parse(indexInput, input, signal)
    const entries = await files.indexProjects()
    check(signal)
    return { workspaces: entries.map(({ workspaceId, title, path }) => ({ workspaceId, title, path })) }
  }

  async function projectBatch(input, signal) {
    const { workspaceIds } = parse(batchInput, input, signal)
    const ids = [...new Set(workspaceIds)]
    const { workspaces: index } = await projectIndex({}, signal)
    const registered = new Map(index.map(item => [item.workspaceId, item]))
    const workspaces = new Array(ids.length)
    let next = 0
    async function worker() {
      while (next < ids.length) {
        check(signal)
        const position = next++
        const workspaceId = ids[position]
        const info = registered.get(workspaceId)
        if (info) {
          try {
            const group = await files.describeProject(workspaceId, signal)
            if (group.workspaceId === workspaceId && group.path === info.path && !group.projectIssue) {
              workspaces[position] = group
              continue
            }
          } catch {
            check(signal)
          }
        }
        // Registry removals, moves and individual probe failures are retryable, not batch errors.
        workspaces[position] = {
          workspaceId, title: info?.title ?? '', path: info?.path ?? '',
          projectRoot: null, projectIssue: 'unavailable', files: [],
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(ids.length, 4) }, worker))
    check(signal)
    return { workspaces }
  }

  return { projectIndex, projectBatch }
}
