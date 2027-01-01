import assert from 'node:assert/strict'
import test from 'node:test'
import { applyGroups, beginGroups, fetchBatch, invalidateProjects, projectIndex, visibleGroups } from '../ui/navigation.js'
import { findProjects, searchScope } from '../ui/find.js'
import { projectGroups, targetIssue, updateFileStatus } from '../ui/model.js'
import { bindFileRead, readRecovery, targetsDoc } from '../ui/read-retry.js'

// Three registrations and the session all reach the same Git root. Their
// selectors and access checks are independent, including on Windows.
const file = { scope: 'project', id: 'local', path: 'D:\\Repo\\AGENTS.md', name: 'AGENTS.md', directory: 'D:\\Repo', status: 'missing' }
const row = (id, size) => ({ workspaceId: id, title: id, path: `D:\\Repo\\${id}`, projectRoot: 'D:\\Repo', scopeKey: `scope-${id}`,
  files: [{ ...file, path: 'd:/repo/agents.md', workspaceId: id, id: `file-${id}`,
    ...(size !== undefined && { status: 'exists', size }) }] })
const index = (scopeGeneration = 1) => ({ cwd: row('a').path, currentWorkspaceId: 'a', files: [file],
  workspaces: ['a', 'b', 'c'].map(id => ({ ...row(id), pending: true, files: [], scopeGeneration })) })
const selection = state => searchScope(state, findProjects(state), new Map([['a', row('a').path], ['b', row('b').path]]))
const retry = id => ({ workspaceIds: [id], retry: true })
function finishRetry(state, result) {
  const request = retry(result.workspaceId)
  return applyGroups(beginGroups(state, request), [result], request)
}

test('项目索引在排入界面更新前检查，重复或缺损的列表不当作项目撤销', () => {
  const a = row('a', 2), offline = { workspaceId: 'b', path: '' }
  for (const rows of [undefined, null, {}, [null], [a, a], ...[
    { workspaceId: '' }, { workspaceId: 'x'.repeat(513) }, { path: {} }, { title: [] }, { scopeKey: 1 },
  ].map(patch => [a, { ...offline, ...patch }])]) assert.throws(() => projectIndex(rows, 1), { code: 'registryError' })
  assert.deepEqual(projectIndex([], 2), [])
  const [first, last] = projectIndex([{ ...a, invalidated: {}, scopeChanged: true }, offline], 7)
  assert.equal(first.scopeGeneration, 7)
  assert.deepEqual(first.files, [])
  assert.equal(first.scopeChanged, undefined)
  assert.equal(first.invalidated, undefined)
  assert.equal(last.path, '')
  assert.equal(last.pending, true)
})

test('索引一度无法定位的项目可以自动恢复，但不能接收索引之前发出的旧读取', () => {
  const b = row('b', 4), value = b.files[0], batch = { workspaceIds: ['b'] }
  const fresh = { files: [{ ...file, status: 'exists', size: 9 }], workspaces: [], indexPending: true }
  const read = bindFileRead(value, fresh)
  const indexed = { ...fresh, indexPending: false, workspaces: projectIndex([{ workspaceId: 'b', path: '' }], 7) }
  assert.throws(() => read(value, indexed), { code: 'workspaceChanged' })
  const denied = { ...value, status: 'unavailable', size: undefined, reason: 'IO_ERROR' }
  const ready = applyGroups(beginGroups(indexed, batch), [{ ...b, files: [denied] }], batch)
  assert.equal(ready.workspaces[0].path, b.path)
  assert.throws(() => read(value, ready), { code: 'workspaceChanged' })
  assert.equal(ready.files[0].size, 9)
  assert.doesNotThrow(() => bindFileRead(denied, ready)(value, ready))
  assert.equal(updateFileStatus(ready, value).workspaces[0].files[0].size, 4)
})

test('搜索重试失败仍可识别原告警；项目检查中只等待，不改为其他同路径入口', () => {
  const b = row('b', 4), { id, workspaceId, path, name } = b.files[0]
  const hit = { id, workspaceId, path, name, line: 2, column: 3, version: '1' }
  const error = { file: hit, code: 'IO_ERROR', search: { query: 'x', caseSensitive: true } }
  const listing = { files: [file], workspaces: [b] }
  const active = readRecovery(null, listing, null, error)
  const waiting = readRecovery(null, beginGroups(listing, retry('b')), null, error)
  assert.equal(active.action, 'retryOpen')
  assert.equal(waiting.scope, 'wait')
  assert.equal(active.retry.search, error.search)
  assert.ok(targetsDoc(waiting, active.file))
  assert.ok(!targetsDoc(waiting, { ...hit, workspaceId: 'a' }))
  assert.ok(!targetsDoc(waiting, { ...hit, scope: 'global' }))
})

test('只拒绝有问题的批次成员，重复 ID、错属或非法大小均不能传播到共享路径', () => {
  const req = { workspaceIds: ['a', 'b'] }, waiting = beginGroups(index(), req)
  const b = row('b', 17), entry = b.files[0]
  for (const bad of [[], [b, b], [null], [{ ...b, title: {} }], [{ ...b, projectRoot: null }],
    [{ ...b, files: null }], [{ ...b, files: [null] }], [{ ...b, files: [entry, entry] }],
    [{ ...b, files: [entry, { ...entry, id: 'other', path: file.path }] }], ...[
      { workspaceId: 'c' }, { scope: 'global' }, { id: '' }, { name: null }, { directory: null }, { path: {} },
      { status: 'other' }, { status: 'missing' }, { reason: {} }, { size: -7 }, { size: 0.5 }, { size: 1048577 }, { size: undefined },
    ].map(patch => [{ ...b, files: [{ ...entry, ...patch }] }])]) {
    const next = applyGroups(waiting, [row('a', 3), ...bad, row('c', 999)], req)
    assert.equal(next.workspaces[1].projectIssue, 'unavailable')
    assert.equal(next.workspaces[1].pending, false)
    assert.deepEqual(next.workspaces[1].files, [])
    assert.equal(next.workspaces[2], waiting.workspaces[2])
    assert.equal(next.files[0].size, 3)
    assert.equal(next.workspaces[0].files[0].size, 3)
    assert.equal(finishRetry(next, b).files[0].size, 17)
  }
})

test('损坏的整批响应不导致页面报错；不可用筛选保留会话回退项目的重试，不列正常文件', () => {
  const request = { workspaceIds: ['a', 'b'] }
  const local = { ...file, id: 'denied', path: 'D:\\Repo\\CLAUDE.md', status: 'unavailable' }
  const state = beginGroups({ ...index(), files: [file, local] }, request)
  for (const rows of [null, undefined, {}, [null]]) {
    const listing = applyGroups(state, rows, request)
    const visible = visibleGroups(projectGroups(listing), '', 'unavailable', 'name', new Map())
    assert.deepEqual(visible.map(item => item.workspaceId), ['a', 'b'])
    assert.equal(visible[0].retry, true)
    assert.deepEqual(visible[0].files, [local])
    assert.deepEqual(visible[1].files, [])
    assert.deepEqual(listing.files, [file, local])
  }
})

test('检索报告失联后，迟到批次仅装入仍有效的项目；自动探测不能代替用户重试', async () => {
  const request = { workspaceIds: ['a', 'b'] }
  const waiting = beginGroups(index(), request)
  const response = Promise.withResolvers()
  const pending = fetchBatch(() => response.promise, request.workspaceIds)
  const searched = findProjects(waiting)
  const offline = invalidateProjects(waiting, searched, { unavailableWorkspaceIds: ['a'] })
  const marker = offline.workspaces[0].invalidated
  assert.ok(marker)
  assert.equal(offline.workspaces[0].pending, false)
  assert.equal(projectGroups(offline)[0].workspaceId, undefined)
  response.resolve({ workspaces: [row('a', 88), row('b', 5), row('c', 42)] })
  const loaded = applyGroups(offline, await pending, request)
  assert.equal(loaded.workspaces[0], offline.workspaces[0])
  assert.equal(loaded.workspaces[1].files[0].size, 5)
  assert.equal(loaded.workspaces[2], waiting.workspaces[2])
  assert.equal(loaded.files[0].size, 5)
  assert.equal(selection(loaded).status, 'findScopeUnavailable')
  const automatic = { workspaceIds: ['a'] }
  const ignored = applyGroups(beginGroups(loaded, automatic), [row('a')], automatic)
  assert.equal(ignored.workspaces[0], offline.workspaces[0])
  assert.equal(ignored.files[0].size, 5)
  const unknown = finishRetry(ignored, { ...row('a'), scopeKey: undefined })
  assert.equal(selection(unknown).status, 'findScopeUnavailable')
  const restored = finishRetry(unknown, row('a', 6))
  assert.deepEqual(selection(restored), { workspaceIds: ['a', 'b'], status: null })
  assert.equal(projectGroups(restored)[0].workspaceId, 'a')
  assert.equal(restored.workspaces[0].invalidated, marker)
  assert.equal(restored.workspaces[0].scopeGeneration, 1)
  assert.equal(invalidateProjects(restored, searched, { changedWorkspaceIds: ['a'] }), restored)
  assert.equal(waiting.workspaces[0].invalidated, undefined)
  assert.equal(waiting.files[0].status, 'missing')
})

test('在途重试遇到新的范围失效也作废；迁移必须刷新，不让前一代同目录结果越界', () => {
  const request = retry('a')
  const before = beginGroups(index(), request)
  const searched = findProjects(before)
  const offline = invalidateProjects(before, searched, { unavailableWorkspaceIds: ['a'] })
  assert.equal(applyGroups(offline, [row('a')], request), offline)
  const mismatch = finishRetry(offline, { ...row('a', 10), scopeKey: 'different' })
  assert.equal(mismatch.workspaces[0].scopeChanged, true)
  assert.deepEqual(selection(mismatch), { workspaceIds: ['b'], status: 'findScopeChanged' })
  assert.equal(finishRetry(mismatch, row('a')).workspaces[0], mismatch.workspaces[0])
  assert.equal(targetIssue({ file: row('a').files[0] }, mismatch, 's'), 'workspaceChanged')
  const fresh = beginGroups(index(2), retry('a'))
  assert.equal(invalidateProjects(fresh, searched, { changedWorkspaceIds: ['a'] }), fresh)
  assert.equal(applyGroups(fresh, [row('a')], request), fresh)
  assert.deepEqual(selection(fresh), { workspaceIds: ['a', 'b'], status: null })
})

test('重试按各工作区最后发起的请求生效，旧成功、旧失败、旧迁移均不能结束新重试', () => {
  const batch = { workspaceIds: ['a', 'b'] }
  const first = beginGroups(index(), batch)
  const searched = findProjects(first)
  const request = retry('a')
  const second = beginGroups(first, request)
  for (const stale of [row('a', 42), { workspaceId: 'a', projectIssue: 'unavailable' }, { workspaceId: 'a', scopeChanged: true }]) {
    const partial = applyGroups(second, [stale, row('b', 3)], batch)
    assert.equal(partial.workspaces[0].pending, true)
    assert.equal(partial.workspaces[0].scopeChanged, undefined)
    assert.equal(partial.files[0].size, 3)
    assert.equal(partial.workspaces[1].pending, false)
    const done = applyGroups(partial, [row('a', 4)], request)
    assert.equal(done.files[0].size, 4)
    assert.equal(done.workspaces[1].files[0].size, 4)
    assert.equal(applyGroups(done, [stale], batch), done)
    assert.equal(invalidateProjects(done, searched, { unavailableWorkspaceIds: ['a'] }), done)
  }
  const last = retry('a')
  const latest = beginGroups(second, last)
  assert.equal(applyGroups(latest, [row('a', 7)], request), latest)
  const failed = applyGroups(latest, [{ workspaceId: 'a', projectIssue: 'unavailable' }], last)
  assert.equal(applyGroups(failed, [row('a', 2)], request), failed)
  assert.equal(failed.workspaces[0].projectIssue, 'unavailable')
  assert.equal(failed.workspaces[0].pending, false)
})

test('确认读取或保存优先于在途批次；后发重试可订正大小、删除和空文件，不共享权限或正文', () => {
  const old = { workspaceIds: ['a', 'b'] }
  const waiting = beginGroups(index(), old)
  const confirmed = updateFileStatus(waiting, { ...file, status: 'exists', size: 9, text: 'private', version: 'v1', reason: 'secret' })
  assert.equal(confirmed.files[0].size, 9)
  assert.equal(confirmed.files[0].text, undefined)
  assert.equal(confirmed.files[0].reason, undefined)
  assert.equal(confirmed.files[0].version, undefined)
  const loaded = applyGroups(confirmed, [row('a', 1), row('b')], old)
  assert.deepEqual(loaded.workspaces.slice(0, 2).map(item => item.files[0].size), [9, 9])
  const denied = row('c')
  denied.files[0] = { ...denied.files[0], id: file.id, status: 'unavailable', reason: 'UNSAFE_PATH' }
  const unavailable = finishRetry(loaded, denied)
  const corrected = finishRetry(unavailable, row('b', 27))
  const missing = finishRetry(corrected, row('a'))
  const empty = finishRetry(missing, row('b', 0))
  for (const [state, size] of [[corrected, 27], [missing, undefined], [empty, 0]]) {
    for (const entry of [state.files[0], state.workspaces[0].files[0], state.workspaces[1].files[0]]) {
      assert.equal(entry.size, size)
      assert.equal(entry.status, size === undefined ? 'missing' : 'exists')
    }
    assert.equal(state.workspaces[2].files[0], denied.files[0])
    assert.equal(state.workspaces[0].files[0].id, 'file-a')
    assert.equal(state.workspaces[1].files[0].workspaceId, 'b')
    assert.equal(state.files[0].id, 'local')
    assert.equal(state.recent, undefined)
  }
  assert.equal(updateFileStatus(empty, denied.files[0]), empty)
  const reread = updateFileStatus(empty, { ...file, status: 'exists', size: 30 })
  assert.equal(reread.workspaces[2].files[0], denied.files[0])
  assert.equal(reread.workspaces[1].files[0].size, 30)
  assert.equal(finishRetry(reread, row('c', 7)).files[0].size, 7)
})

test('多批共享路径以探测发起顺序为准；后发值可越过保存屏障，旧值不得反向传播', () => {
  const batch = { workspaceIds: ['a', 'b'] }
  const waiting = beginGroups(index(), batch)
  const saved = updateFileStatus(waiting, { ...file, status: 'exists', size: 9 })
  const newest = finishRetry(saved, row('a', 17))
  const late = applyGroups(newest, [{ ...row('a'), scopeChanged: true }, row('b', 3)], batch)
  assert.equal(late.workspaces[0].files[0].size, 17)
  assert.equal(late.workspaces[1].files[0].size, 17)
  assert.equal(late.files[0].size, 17)
  assert.equal(late.recent, undefined)
  // Replaying updaters against the same input must not consume request tokens
  // or mutate metadata retained by an earlier React state snapshot.
  assert.deepEqual(applyGroups(saved, [row('a'), row('b')], batch), applyGroups(saved, [row('a'), row('b')], batch))
  assert.equal(applyGroups(saved, [row('a'), row('b')], batch).files[0].size, 9)
  assert.equal(applyGroups(waiting, [row('a'), row('b', 3)], batch).files[0].size, 3)
})
