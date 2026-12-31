import assert from 'node:assert/strict'
import test from 'node:test'
import { applyGroups, beginGroups, fetchBatch, invalidateProjects, projectBatches, sharedBy, visibleGroups } from '../ui/navigation.js'
import { fileDoc, projectGroups, targetIssue, updateFileStatus } from '../ui/model.js'
import { createDrafts, openEntry } from '../ui/drafts.js'
import { planMerge, restoreMerge } from '../ui/merge.js'
import { findProjects, scopeResult, searchScope } from '../ui/find.js'
import { fileFormat } from '../lib/format.js'

const file = { id: 'file', scope: 'project', path: '/repo/AGENTS.md', directory: '/repo', name: 'AGENTS.md', status: 'missing' }
const group = id => ({ workspaceId: id, path: `/repo/${id}`, title: id, projectRoot: '/repo', files: [{ ...file, id, workspaceId: id }] })
const listing = { cwd: '/repo/z', files: [file], workspaces: [group('a'), group('b'), group('z')] }
function probe(source, rows, retry = false) {
  const request = { workspaceIds: rows.map(row => row.workspaceId), retry }
  return applyGroups(beginGroups(source, request), rows, request)
}

test('21 当前与草稿所在项目首批探测，先展示会话入口，不等待全量项目', () => {
  const index = Array.from({ length: 45 }, (_, i) => group(String(i)))
  const batches = projectBatches(index, '/repo/43', '44')
  assert.deepEqual(batches[0], ['43', '44', '0', '1'])
  assert.deepEqual(batches.map(b => b.length), [4, 16, 16, 9])
  assert.equal(new Set(batches.flat()).size, 45)
  const local = projectGroups({ ...listing, workspaces: [{ ...group('z'), pending: true, files: [] }] })
  assert.deepEqual(local[0].files, [file])
  assert.equal(local[0].sessionOnly, true)
  assert.equal(projectGroups({ ...listing, workspaces: [] })[0].sessionOnly, true)
  assert.ok(!projectGroups(listing)[0].sessionOnly)
})
test('37 个同目录工作区只优先当前项目与草稿，批次保序、不重不漏', () => {
  const ids = Array.from({ length: 37 }, (_, i) => String(i))
  const index = ids.map(workspaceId => ({ workspaceId, path: 'D:\\Shared' }))
  const cwd = 'd:/shared'
  const batches = projectBatches(index, cwd, '36', '35')
  assert.deepEqual(batches.map(batch => batch.length), [4, 16, 16, 1])
  assert.deepEqual(batches.flat(), ['35', '36', ...ids.slice(0, 35)])
  assert.deepEqual(projectBatches(index, cwd, '35', '36'), batches)
  assert.deepEqual(projectBatches([...index, index[0], index[36]], cwd, '36', '35'), batches)
  assert.deepEqual(projectBatches(index, cwd, '36', '36').flat(), ['36', ...ids.slice(0, 36)])
  assert.deepEqual(projectBatches(index, cwd, '36').flat(), ['36', ...ids.slice(0, 36)])
  assert.deepEqual(projectBatches(index, cwd, 'missing', '36').flat(), ['36', ...ids.slice(0, 36)])
  assert.deepEqual(index.map(item => item.workspaceId), ids)
})
test('分批和分组均拒绝失效范围或不匹配的身份；只有旧宿主可按唯一目录推断', () => {
  const ids = ['a', 'b', 'c', 'd', 'other', 'z']
  const index = ids.map(group)
  assert.deepEqual(projectBatches(index, listing.cwd).flat(), ['z', 'a', 'b', 'c', 'd', 'other'])
  for (const [currentWorkspaceId, patch] of [[null, {}], ['missing', {}], ['other', {}],
    ['z', { path: '' }], ['z', { scopeChanged: true }], ['z', { scopeUnavailable: true }]]) {
    const workspaces = [...index.slice(0, -1), { ...group('z'), ...patch }]
    assert.equal(projectGroups({ ...listing, workspaces, currentWorkspaceId })[0].sessionOnly, true)
    assert.deepEqual(projectBatches(workspaces, listing.cwd, undefined, currentWorkspaceId).flat(), ids)
  }
})
test('同一目录有多个同名工作区时优先所属 ID，不猜测归属；会话换目录后不冒用身份', () => {
  const same = { ...group('other'), title: 'z', path: listing.cwd }
  const multiple = { ...listing, workspaces: [same, group('z')] }
  const groups = projectGroups({ ...multiple, currentWorkspaceId: 'z' })
  assert.equal(groups[0].workspaceId, 'z')
  assert.equal(groups[0].current, true)
  assert.equal(groups[1].current, false)
  assert.equal(projectGroups(multiple)[0].sessionOnly, true)
  assert.equal(projectGroups({ ...listing, currentWorkspaceId: 'other' })[0].sessionOnly, true)
  const other = projectGroups({ ...listing, cwd: '/repo/a', currentWorkspaceId: 'z' })[0]
  assert.equal(other.sessionOnly, true)
  assert.equal(other.path, '/repo/a')
})
test('批量加载保留索引范围标识；单项失败不绑定新主目录', () => {
  const item = { ...group('z'), scopeKey: 'snapshot', pending: true }
  const source = { ...listing, workspaces: [item] }
  const [row] = probe(source, [group('z')]).workspaces
  assert.equal(row.scopeKey, 'snapshot')
  assert.equal(row.pending, false)
  const [moved] = probe(source, [{ ...group('z'), path: '/moved' }]).workspaces
  assert.equal(moved.projectIssue, 'unavailable')
  assert.deepEqual(moved.files, [])
})
test('范围失效：旧目录仅供辨认，保留其他勾选，会话入口不冒用失效的登记 ID', () => {
  const current = { ...group('z'), scopeKey: 'original' }
  const sibling = { ...group('other'), title: 'z', path: current.path }
  const source = { ...listing, currentWorkspaceId: 'z', workspaces: [current, sibling] }
  const checked = new Map([['z', current.path], ['other', sibling.path]])
  const doc = { file: current.files[0] }
  for (const patch of [{ path: '/moved' }, { scopeChanged: true }, { scopeKey: 'changed' },
    { path: '', scopeChanged: true, projectIssue: 'unavailable' }]) {
    const after = probe(source, [{ ...current, ...patch }])
    const [stale] = after.workspaces
    assert.equal(stale.scopeChanged, true)
    assert.equal(stale.path, current.path)
    assert.deepEqual(stale.files, [])
    assert.equal(targetIssue(doc, after, 's'), 'workspaceChanged')
    const groups = projectGroups(after)
    assert.equal(groups[0].sessionOnly, true)
    assert.equal(groups[0].workspaceId, undefined)
    assert.deepEqual(groups[0].files, [file])
    assert.ok(groups.slice(1).every(g => !g.current))
    const late = probe(after, [current], true)
    assert.deepEqual(searchScope(late, findProjects(late), checked), { workspaceIds: ['other'], status: 'findScopeChanged' })
    assert.equal(targetIssue(doc, late, 's'), 'workspaceChanged')
  }
  const unavailable = probe(source, [{ workspaceId: 'z', projectIssue: 'unavailable', files: [] }])
  assert.deepEqual(searchScope(unavailable, findProjects(unavailable), checked), { workspaceIds: ['z', 'other'], status: null })
  assert.equal(targetIssue(doc, probe(unavailable, [current], true), 's'), null)
})
test('混合失效仅取消已迁移的勾选，失联保留旧目录直至成功重试，迟到通知不会污染新范围', async () => {
  const checked = new Map(listing.workspaces.map(row => [row.workspaceId, row.path]))
  const searched = findProjects(listing)
  const result = { changedWorkspaceIds: ['a'], unavailableWorkspaceIds: ['z'] }
  const after = invalidateProjects(listing, searched, result)
  assert.equal(after.workspaces[0].scopeChanged, true)
  assert.equal(after.workspaces[2].path, listing.cwd)
  assert.equal(after.workspaces[2].scopeUnavailable, true)
  assert.equal(projectGroups(after)[0].workspaceId, undefined)
  const selection = state => searchScope(state, findProjects(state), checked)
  assert.deepEqual(selection(after), { workspaceIds: ['b', 'z'], status: 'findScopeChanged' })
  const warning = scopeResult({ hits: ['old'] }, selection(after).status)
  checked.delete('a')
  assert.deepEqual(selection(after), { workspaceIds: [], status: 'findScopeUnavailable' })
  assert.deepEqual(scopeResult(warning, selection(after).status), { error: 'findScopeChanged' })
  const failed = probe(after, await fetchBatch(async () => { throw Error() }, ['z']), true)
  assert.equal(selection(failed).status, 'findScopeUnavailable')
  const restored = probe(failed, [group('z')], true)
  assert.deepEqual(selection(restored), { workspaceIds: ['b', 'z'], status: null })
  const fresh = { ...listing, workspaces: [{ ...group('a'), path: '/new' }, { ...group('z'), scopeKey: 'new' }] }
  assert.equal(invalidateProjects(fresh, searched, result), fresh)
  assert.equal(invalidateProjects(null, searched, result), null)
})
test('主目录暂时失联后，重连原目录恢复手工合并，迁往新目录则隔离旧稿和勾选', async () => {
  const entry = (path, id) => ({ ...file, workspaceId: 'z', id, path: `${path}/AGENTS.md`, directory: path,
    status: 'exists', size: 4, version: 'v1', text: 'base', format: fileFormat('base') })
  const original = entry('/old', 'old-id')
  const draft = { ...fileDoc(original, 's'), text: 'mine' }
  const latest = { ...original, version: 'v2', text: 'external', size: 8 }
  const shelf = createDrafts(), checked = new Map([['z', '/old']])
  shelf.track(draft)
  shelf.pause(draft, latest, { plan: planMerge(draft, latest), choices: [{ text: 'manual' }] })
  for (const path of ['/old', '']) {
    const index = { workspaces: [{ workspaceId: 'z', path, scopeKey: path ? 'old' : null, files: [] }] }
    const offline = probe(index, [{ workspaceId: 'z', scopeUnavailable: true }])
    assert.equal(searchScope(offline, findProjects(offline), checked).status, 'findScopeUnavailable')
    assert.equal(targetIssue(draft, offline, 's'), 'workspaceChanged')
    for (const moved of [false, true]) {
      const fresh = moved ? entry('/new', 'new-id') : latest
      const listing = probe(offline, [{ workspaceId: 'z', path: moved ? '/new' : '/old', projectRoot: fresh.directory,
        scopeKey: moved ? 'new' : 'old', files: [fresh] }], true)
      const selection = searchScope(listing, findProjects(listing), checked)
      assert.equal(targetIssue(draft, listing, 's'), moved ? 'workspaceChanged' : null)
      assert.deepEqual(selection, moved ? { workspaceIds: [], status: 'findScopeChanged' } : { workspaceIds: ['z'], status: null })
      // Opening the new location requires an explicit selection from a refreshed index.
      const { next, issue } = await openEntry(shelf, fresh, 'new-session', async () => fresh)
      assert.equal(issue, null)
      const saved = shelf.paused(next)
      if (moved) {
        assert.equal(next.text, 'base'); assert.equal(saved, null)
      } else {
        assert.equal(next.text, 'mine')
        assert.equal(restoreMerge(next, saved.latest, saved.state).resolve(saved.state.choices).text, 'manual')
      }
      assert.equal(shelf.get(draft), draft)
      assert.equal(shelf.paused(draft).state.choices[0].text, 'manual')
    }
  }
})
test('22 批次失败保留目录，一项重试不重查其他目录，不采纳已移动目标', async () => {
  const failed = probe(listing, await fetchBatch(async () => { throw Error() }, ['a', 'b']))
  assert.equal(failed.workspaces[0].path, '/repo/a')
  const retry = await fetchBatch(async (name, input) => {
    assert.equal(name, 'projectBatch'); assert.deepEqual(input.workspaceIds, ['a']); return { workspaces: [group('a')] }
  }, ['a'])
  const next = probe(failed, retry, true)
  assert.equal(next.workspaces[0].files.length, 1)
  assert.equal(next.workspaces[1].projectIssue, 'unavailable')
  assert.equal(probe(next, [{ ...group('b'), path: '/moved' }], true).workspaces[1].files.length, 0)
})
test('23–24 按状态、项目名、文件数筛选排序，当前始终置顶', () => {
  const groups = projectGroups(listing)
  groups[2].files = [{ ...file, status: 'exists' }]
  const query = (status, sort = 'name') => visibleGroups(groups, '', status, sort, new Map([[file.path, true]])).map(g => g.workspaceId)
  assert.deepEqual(query('missing'), ['z', 'a'])
  assert.deepEqual(query('dirty'), ['z', 'a', 'b'])
  assert.deepEqual(query('all', 'count'), ['z', 'b', 'a'])
  groups[1].projectIssue = 'unavailable'; groups[1].files = []
  assert.deepEqual(query('unavailable'), ['a'])
})
test('25 同一路径跨项目同步更新，迟到的探测不覆盖刚保存的状态或绕过不可用标记', () => {
  assert.equal(sharedBy(listing, file).length, 3)
  const request = { workspaceIds: ['a', 'b'] }
  const saved = updateFileStatus(beginGroups(listing, request), { ...file, status: 'exists', text: 'private', size: 7 })
  const bad = { ...group('b'), files: [{ ...file, workspaceId: 'b', status: 'unavailable' }] }
  const result = applyGroups(saved, [group('a'), bad], request)
  assert.deepEqual(result.workspaces.map(g => g.files[0].status), ['exists', 'unavailable', 'exists'])
  assert.ok(!JSON.stringify(result).includes('private'))
})
