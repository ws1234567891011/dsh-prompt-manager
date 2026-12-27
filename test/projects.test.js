import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import test from 'node:test'
import { projectEndpoints } from '../lib/projects.js'

function registry(count = 3) {
  return Array.from({ length: count }, (_, i) => ({ workspaceId: `w${i}`, title: '同名', path: `/repo/${i}` }))
}

function describe(info) {
  return { ...info, projectRoot: info.path, projectIssue: null, files: [{ id: `f-${info.workspaceId}`, status: 'missing' }] }
}

test('索引不探测目录或读取正文，只保留登记顺序、名称与路径', async () => {
  const index = registry()
  const { projectIndex } = projectEndpoints({
    indexProjects: () => index.map(item => ({ ...item, sessionIds: ['private'], files: ['not indexed'] })),
    describeProject: () => assert.fail(), read: () => assert.fail(),
  })
  assert.deepEqual(await projectIndex({}), { workspaces: index })
})

test('只查选定工作区，去重并保序；失效、迁移、探测失败互不影响且可单独重试', async () => {
  const index = registry(5)
  const probes = []
  let broken = true
  const { projectBatch } = projectEndpoints({
    indexProjects: () => index,
    async describeProject(id) {
      probes.push(id)
      const info = index.find(item => item.workspaceId === id)
      if (id === 'w1' && broken) throw new Error('private details')
      if (id === 'w2') return describe({ ...info, path: '/moved' })
      if (id === 'w3') return { ...describe(info), projectIssue: 'unavailable' }
      return describe(info)
    },
  })
  const { workspaces } = await projectBatch({ workspaceIds: ['w2', 'gone', 'w1', 'w1', 'w3', 'w0'] })
  assert.deepEqual(probes, ['w2', 'w1', 'w3', 'w0'])
  assert.deepEqual(workspaces.map(item => item.workspaceId), ['w2', 'gone', 'w1', 'w3', 'w0'])
  for (const [i, info] of [index[2], { workspaceId: 'gone', title: '', path: '' }, index[1], index[3]].entries()) {
    const movedOrRemoved = i < 2
    assert.deepEqual(workspaces[i], { ...info, projectIssue: 'unavailable', projectRoot: null, files: [],
      ...(movedOrRemoved && { scopeChanged: true }) })
  }
  assert.deepEqual(workspaces[4], describe(index[0]))
  broken = false
  assert.deepEqual(await projectBatch({ workspaceIds: ['w1'] }), { workspaces: [describe(index[1])] })
  assert.equal(probes.length, 5)
})

test('慢项目完成后复核先返回的登记项：迁移和注销作废，暂时不可用可重试，改名不影响范围', async () => {
  const initial = registry(5).map((row, i) => ({ ...row, scopeKey: String(i).repeat(64) }))
  let current = initial
  const requests = [], workspaceIds = initial.map(row => row.workspaceId)
  const { projectBatch } = projectEndpoints({
    indexProjects(ids) { requests.push(ids); return current },
    async describeProject(id) {
      const row = initial.find(item => item.workspaceId === id)
      if (id === 'w4') {
        await setImmediate()
        current = [{ ...initial[0], path: '/new', scopeKey: 'a'.repeat(64) },
          { ...initial[2], path: '', scopeKey: null }, { ...initial[3], title: 'renamed' }, initial[4]]
      }
      return describe(row)
    },
  })
  const { workspaces } = await projectBatch({ workspaceIds: [...workspaceIds, 'w0'] })
  assert.deepEqual(requests, [workspaceIds, workspaceIds])
  for (const [i, row] of workspaces.slice(0, 3).entries()) {
    assert.equal(row.path, initial[i].path)
    assert.equal(row.projectIssue, 'unavailable')
    assert.equal(row.projectRoot, null)
    assert.deepEqual(row.files, [])
    assert.equal(row.scopeChanged, i < 2 ? true : undefined)
    assert.equal(row.scopeUnavailable, i === 2 ? true : undefined)
  }
  assert.deepEqual(workspaces.slice(3), initial.slice(3).map(describe))
})

test('批次开始、探测期间或复核时目录失联，均保留登记身份并允许重试', async () => {
  const index = registry(1), missing = [{ ...index[0], path: '' }]
  for (const phase of ['start', 'probe', 'finish']) {
    let snapshots = 0
    const { projectBatch } = projectEndpoints({
      indexProjects() {
        snapshots++
        return (snapshots === 1 && phase === 'start') || (snapshots === 2 && phase === 'finish') ? missing : index
      },
      describeProject: () => ({ ...describe(index[0]), ...(snapshots === 1 && phase === 'probe' && { scopeUnavailable: true }) }),
    })
    const input = { workspaceIds: ['w0'] }
    const { workspaces: [row] } = await projectBatch(input)
    assert.equal(row.scopeUnavailable, true)
    assert.equal(row.scopeChanged, undefined)
    assert.deepEqual(row.files, [])
    assert.deepEqual((await projectBatch(input)).workspaces, [describe(index[0])])
  }
})

test('探测内已观察到的迁移不会因目录恢复而丢失；最终复核期间取消不返回旧结果', async () => {
  const index = registry(1), controller = new AbortController()
  let snapshots = 0
  const { projectBatch } = projectEndpoints({
    indexProjects() { if (++snapshots === 4) controller.abort(); return index },
    describeProject: () => ({ ...describe(index[0]), scopeChanged: true }),
  })
  const request = { workspaceIds: ['w0'] }
  const { workspaces: [row] } = await projectBatch(request)
  assert.equal(row.scopeChanged, true)
  assert.deepEqual(row.files, [])
  await assert.rejects(projectBatch(request, controller.signal), { code: 'CANCELLED' })
})

test('批量探测最多四路并发，乱序完成不改变输出顺序', async () => {
  const index = registry(32)
  const workspaceIds = index.map(item => item.workspaceId).reverse()
  let active = 0, peak = 0
  const { projectBatch } = projectEndpoints({
    indexProjects: () => index,
    async describeProject(id) {
      peak = Math.max(peak, ++active)
      await setImmediate()
      if (id === 'w31') await setImmediate()
      active--
      return describe(index.find(item => item.workspaceId === id))
    },
  })
  const { workspaces } = await projectBatch({ workspaceIds })
  assert.equal(peak, 4)
  assert.deepEqual(workspaces.map(item => item.workspaceId), workspaceIds)
})

test('取消时不再派发，不把取消错误当作单项失效；拒绝路径字段、会话或过大批次', async () => {
  const index = registry(33)
  const controller = new AbortController()
  let calls = 0
  const { projectIndex, projectBatch } = projectEndpoints({
    indexProjects: () => index,
    async describeProject(id, signal) {
      calls++
      assert.equal(signal, controller.signal)
      controller.abort()
      signal.throwIfAborted()
    },
  })
  const bad = { code: 'INVALID_REQUEST' }, cancelled = { code: 'CANCELLED' }
  await assert.rejects(projectIndex({ sessionId: 's' }), bad)
  for (const workspaceIds of [[], [''], [null], ['x'.repeat(513)], index.map(item => item.workspaceId)]) {
    await assert.rejects(projectBatch({ workspaceIds }), bad)
  }
  await assert.rejects(projectBatch({ workspaceIds: ['w1'], path: '/elsewhere' }), bad)
  const args = { workspaceIds: ['w1', 'w2', 'w3'] }
  await assert.rejects(projectBatch(args, controller.signal), cancelled)
  await assert.rejects(projectIndex({}, controller.signal), cancelled)
  await assert.rejects(projectBatch(args, controller.signal), cancelled)
  assert.equal(calls, 1)
})
