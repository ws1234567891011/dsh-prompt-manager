import assert from 'node:assert/strict'
import test from 'node:test'
import { applyGroups, fetchBatch, projectBatches, sharedBy, visibleGroups } from '../ui/navigation.js'
import { projectGroups, updateFileStatus } from '../ui/model.js'

const file = { id: 'file', scope: 'project', path: '/repo/AGENTS.md', status: 'missing' }
const group = id => ({ workspaceId: id, path: `/repo/${id}`, title: id, files: [{ ...file, id, workspaceId: id }] })
const listing = { cwd: '/repo/z', files: [file], workspaces: [group('a'), group('b'), group('z')] }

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
test('22 批次失败保留目录，一项重试不重查其他目录，不采纳已移动目标', async () => {
  const failed = applyGroups(listing, await fetchBatch(async () => { throw Error() }, ['a', 'b']))
  assert.equal(failed.workspaces[0].path, '/repo/a')
  const retry = await fetchBatch(async (name, input) => {
    assert.equal(name, 'projectBatch'); assert.deepEqual(input.workspaceIds, ['a']); return { workspaces: [group('a')] }
  }, ['a'])
  const next = applyGroups(failed, retry)
  assert.equal(next.workspaces[0].files.length, 1)
  assert.equal(next.workspaces[1].projectIssue, 'unavailable')
  assert.equal(applyGroups(next, [{ ...group('b'), path: '/moved' }]).workspaces[1].files.length, 0)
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
  const saved = updateFileStatus(listing, { ...file, status: 'exists', text: 'private', size: 7 })
  const bad = { ...group('b'), files: [{ ...file, status: 'unavailable' }] }
  const result = applyGroups(saved, [group('a'), bad])
  assert.deepEqual(result.workspaces.map(g => g.files[0].status), ['exists', 'unavailable', 'exists'])
  assert.ok(!JSON.stringify(result).includes('private'))
})
