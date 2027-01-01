import assert from 'node:assert/strict'
import test from 'node:test'
import { createDrafts, openEntry } from '../ui/drafts.js'
import { findProjects } from '../ui/find.js'
import { fileDoc, payload, targetIssue, updateFileStatus } from '../ui/model.js'
import { applyGroups, beginGroups, invalidateProjects, projectBatches, projectIndex } from '../ui/navigation.js'
import { currentReview, entryConflict, reviewStamp } from '../ui/review.js'

// The session and several projects deliberately reuse an ID. A reaches the
// same ancestor via a Windows alias: shared bytes, independent permissions.
const entry = (workspaceId, patch) => ({ scope: 'project', id: 'shared', path: 'D:\\Repo\\AGENTS.md',
  directory: 'D:\\Repo', name: 'AGENTS.md', ...(workspaceId && { workspaceId }), ...patch })
const denied = (id, patch) => entry(id, { status: 'unavailable', reason: 'IO_ERROR', ...patch })
const readable = (id, size) => entry(id, { status: 'exists', size })
const snapshot = (id, text = 'base', version = 'v1') => ({
  ...(text === null ? entry(id, { status: 'missing' }) : readable(id, Buffer.byteLength(text))),
  text: text ?? '', version: text === null ? null : version, format: { bom: false, eol: null, finalNewline: false },
})
const asA = file => ({ ...file, id: 'a-id', path: 'd:/repo/AGENTS.md', directory: 'd:/repo' })
const group = (id, ...files) => ({ workspaceId: id, path: `D:\\Repo\\${id}`, projectRoot: 'D:\\Repo', scopeKey: `scope-${id}`, files })
const refusal = id => group(id, denied(id))
const listing = () => ({ files: [denied()], workspaces: [group('a', asA(readable('a', 1))), refusal('b'), refusal('c'), refusal('d')] })
const project = (state, id) => state.workspaces.find(item => item.workspaceId === id)
const at = (state, id) => project(state, id).files[0]
const retry = (...workspaceIds) => ({ workspaceIds, retry: true })
function publicStatus(file, status, size) {
  assert.equal(file.status, status)
  assert.equal(file.size, size)
  for (const key of ['reason', 'text', 'version', 'format']) assert.equal(file[key], undefined, key)
}

test('重试 B 恢复精确入口并保留共享草稿；可用别名只同步大小，其他入口仍拒绝', async () => {
  const before = listing(), shelf = createDrafts()
  shelf.track({ ...fileDoc(asA(snapshot('a')), 's'), text: 'mine' })
  const { value, next, issue } = await openEntry(shelf, at(before, 'b'), 's', async (method, input) => {
    assert.equal(method, 'readProjectFile')
    assert.deepEqual(input, { workspaceId: 'b', id: 'shared' })
    return snapshot('b')
  })
  assert.equal(issue, null)
  assert.deepEqual(payload(next), { workspaceId: 'b', id: 'shared', version: 'v1', text: 'mine' })
  const after = updateFileStatus(before, value)
  shelf.track(next)
  assert.ok(reviewStamp({ doc: next, listing: after, sessionId: 's' }, shelf))
  assert.deepEqual(at(after, 'b'), readable('b', 4))
  assert.deepEqual(at(after, 'a'), asA(readable('a', 4)))
  assert.deepEqual(at(after, 'c'), denied('c'))
  assert.deepEqual(after.files, [denied()])
  assert.deepEqual(before, listing())
  assert.equal(updateFileStatus(before, denied('b')), before)
})

test('会话与全局入口按作用域恢复，不向同路径的登记项目传递权限', () => {
  for (const scope of ['global', 'project']) {
    const before = { ...listing(), files: [denied(undefined, { scope })] }
    const wrong = updateFileStatus(before, { ...snapshot(), scope: scope === 'global' ? 'project' : 'global' })
    assert.deepEqual(wrong.files, [denied(undefined, { scope })])
    const after = updateFileStatus(before, { ...snapshot(), scope })
    publicStatus(after.files[0], 'exists', 4)
    assert.equal(after.files[0].scope, scope)
    assert.deepEqual(at(after, 'b'), denied('b'))
  }
})

test('文件 ID、原始路径、名称或目录不符时，已有行与迟到行都不能借用确认', () => {
  const request = retry('b'), value = snapshot('b')
  const confirmed = updateFileStatus(beginGroups(listing(), request), value)
  for (const patch of [{ id: 'other' }, { path: 'd:/repo/AGENTS.md' }, { name: 'CLAUDE.md' }, { directory: 'd:/repo' }]) {
    const rows = [group('b', denied('b', patch))]
    const direct = updateFileStatus({ files: [], workspaces: rows }, value)
    const late = applyGroups(confirmed, rows, request)
    for (const state of [direct, late]) assert.deepEqual(at(state, 'b'), denied('b', patch))
  }
})

for (const text of [null, '']) test(`重试读到${text === null ? '已删除' : '零字节'}文件，不替换旧草稿基线`, async () => {
  const before = listing(), shelf = createDrafts()
  shelf.track({ ...fileDoc(asA(snapshot('a')), 's'), text: 'mine' })
  const { value, next, issue } = await openEntry(shelf, at(before, 'b'), 's', async () => snapshot('b', text, 'v2'))
  const after = updateFileStatus(before, value)
  assert.equal(issue, 'STALE_VERSION')
  assert.equal(next.file.version, 'v1')
  assert.equal(next.text, 'mine')
  for (const id of ['a', 'b']) publicStatus(at(after, id), value.status, value.size)
  assert.equal(entryConflict(next, after), text === null)
  assert.equal(targetIssue(next, after, 's'), null)
})

test('首批目录返回前已读到 B，迟到的拒绝不覆盖 B，也不解锁 C', () => {
  const request = { workspaceIds: ['b', 'c'] }, rows = [refusal('b'), refusal('c')]
  const waiting = beginGroups({ files: [], workspaces: projectIndex(rows, 1) }, request)
  const confirmed = updateFileStatus(waiting, snapshot('b'))
  const result = applyGroups(confirmed, rows, request)
  assert.deepEqual(at(applyGroups(waiting, rows, request), 'b'), denied('b'))
  publicStatus(at(result, 'b'), 'exists', 4)
  assert.deepEqual(at(result, 'c'), denied('c'))
  assert.equal(result.recent, undefined)
  assert.deepEqual(applyGroups(confirmed, rows, request), result)
})

test('同批 B、C 独立确认，后发 A 的大小优先，D 不因此获得权限', () => {
  const old = retry('b', 'c', 'd'), newer = retry('a')
  const first = updateFileStatus(beginGroups(listing(), old), snapshot('b'))
  const both = updateFileStatus(first, snapshot('c', 'second', 'v2'))
  assert.deepEqual(at(both, 'b'), readable('b', 6))
  const updated = applyGroups(beginGroups(both, newer), [group('a', asA(readable('a', 37)))], newer)
  const result = applyGroups(updated, old.workspaceIds.map(refusal), old)
  for (const id of ['a', 'b', 'c']) publicStatus(at(result, id), 'exists', 37)
  assert.deepEqual(at(result, 'd'), denied('d'))
  assert.equal(result.recent, undefined)
})

test('同一项目两份文件的确认互不覆盖，重放旧状态不借用新确认', () => {
  const other = { id: 'other', name: 'CLAUDE.md', path: 'D:\\Repo\\CLAUDE.md' }
  const request = retry('b'), rows = [group('b', denied('b'), denied('b', other))]
  const first = updateFileStatus(beginGroups(listing(), request), snapshot('b'))
  const both = updateFileStatus(first, { ...snapshot('b', null), ...other })
  const files = state => project(applyGroups(state, rows, request), 'b').files
  assert.deepEqual(files(first)[1], denied('b', other))
  const [a, b] = files(both)
  publicStatus(a, 'exists', 4)
  publicStatus(b, 'missing', undefined)
})

test('后发 B 拒绝在两种返回顺序下都生效，A 的新读取不延长 B 的授权', () => {
  const old = retry('b', 'c'), latest = retry('b')
  const confirmed = updateFileStatus(beginGroups(listing(), old), snapshot('b'))
  const waiting = updateFileStatus(beginGroups(confirmed, latest), asA(snapshot('a', 'new bytes', 'v2')))
  const finishOld = state => applyGroups(state, [group('b', readable('b', 2)), refusal('c')], old)
  const finishLatest = state => applyGroups(state, [refusal('b')], latest)
  for (const state of [finishOld(finishLatest(waiting)), finishLatest(finishOld(waiting))]) {
    assert.deepEqual(at(state, 'b'), denied('b'))
    assert.deepEqual(at(state, 'a'), asA(readable('a', 9)))
    assert.equal(targetIssue(fileDoc(snapshot('b'), 's'), state, 's'), 'workspaceChanged')
    assert.equal(state.recent, undefined)
  }
})

test('缺行、整组异常或范围失效时，不凭单文件确认补造入口', () => {
  const request = retry('b'), state = updateFileStatus(beginGroups(listing(), request), snapshot('b'))
  for (const rows of [[], [group('b')], [refusal('b'), refusal('b')], [group('b', denied('b', { size: 1 }))],
    [group('b', denied('c'))], [{ ...refusal('b'), projectIssue: 'unavailable' }], [{ ...refusal('b'), scopeKey: 'moved' }]]) {
    const result = applyGroups(state, rows, request)
    assert.deepEqual(project(result, 'b').files, [])
    assert.equal(result.recent, undefined)
  }
  const offline = invalidateProjects(state, findProjects(state), { unavailableWorkspaceIds: ['b'] })
  assert.equal(offline.recent, undefined)
  assert.deepEqual(project(applyGroups(offline, [refusal('b')], request), 'b').files, [])
})

test('第二批发出前 E 已手动恢复，自动探测只加载 F，不打断 E 的新检查', () => {
  const workspaces = projectIndex([...'abcdef'].map(id => group(id)), 1)
  const [first, second] = projectBatches(workspaces)
  assert.deepEqual(second, ['e', 'f'])
  const batch = { workspaceIds: first }, manual = retry('e'), automatic = { workspaceIds: second }
  const waiting = beginGroups({ files: [], workspaces }, batch)
  const offline = invalidateProjects(waiting, findProjects(waiting), { unavailableWorkspaceIds: ['e'] })
  assert.ok(project(offline, 'e').scopeUnavailable)
  const restored = applyGroups(beginGroups(offline, manual), [group('e', readable('e', 4))], manual)
  const shelf = createDrafts(), doc = { ...fileDoc(snapshot('e'), 's'), text: 'mine' }
  shelf.track(doc)
  const view = { doc, listing: restored, sessionId: 's' }, stamp = reviewStamp(view, shelf)
  assert.ok(stamp)
  const loaded = applyGroups(restored, first.map(id => group(id)), batch)
  const pending = beginGroups(loaded, automatic)
  const f = { ...readable('f', 7), path: 'D:\\Repo\\f\\AGENTS.md', directory: 'D:\\Repo\\f' }
  const done = applyGroups(pending, [refusal('e'), group('f', f)], automatic)
  for (const listing of [loaded, pending, done]) {
    assert.equal(project(listing, 'e').pending, false)
    assert.ok(currentReview(stamp, { ...view, listing }, shelf))
  }
  assert.equal(project(pending, 'f').pending, true)
  assert.equal(project(done, 'f').pending, false)
  assert.deepEqual(at(done, 'f'), f)
  assert.equal(done.recent, undefined)
})
