import assert from 'node:assert/strict'
import test from 'node:test'
import { searchEndpoints } from '../lib/search.js'
import { createFindRunner, findLabels, findProjects, groupHits, locateHit, searchScope, selectedProjects, validFindQuery } from '../ui/find.js'

test('仅限登记项目，初始不勾选；保留选择顺序，移除或迁移后不再沿用旧勾选', () => {
  const a = { workspaceId: 'a', path: '/one', title: '同名' }
  const b = { workspaceId: 'b', path: '/two', title: '同名' }
  const listing = { cwd: '/other', workspaces: [a, b, a, { path: '/other' }, { workspaceId: '', path: '/none' }] }
  const projects = findProjects(listing)
  assert.deepEqual([...projects.values()], [a, b])
  assert.deepEqual(selectedProjects(projects, new Map()), [])
  const checked = new Map([['b', '/two'], ['a', '/one'], ['other', '/other']])
  assert.deepEqual(selectedProjects(projects, checked), ['b', 'a'])
  assert.deepEqual(selectedProjects(findProjects({ workspaces: [{ ...b, files: [] }, { ...a, path: '/moved' }] }), checked), ['b'])
  assert.deepEqual(selectedProjects(findProjects({ ...listing, registryError: true }), checked), [])
})

test('面板刷新中或目录暂不可用时不清除勾选；成功后只保留 ID 和目录均未变化的项目', () => {
  const checked = new Map([['b', '/two'], ['a', '/one']])
  const a = { workspaceId: 'a', path: '/one' }, b = { workspaceId: 'b', path: '/two' }
  const scope = listing => searchScope(listing, findProjects(listing), checked)
  assert.deepEqual(scope({ indexPending: true, workspaces: [] }), { workspaceIds: [], status: 'loading' })
  assert.deepEqual(scope({ registryError: true, workspaces: [a] }), { workspaceIds: [], status: 'registryError' })
  assert.deepEqual(scope({ workspaces: [a, { ...b, pending: true }] }), { workspaceIds: ['b', 'a'], status: null })
  for (const workspaces of [[a], [a, { ...b, path: '/moved' }], [a, { ...b, workspaceId: 'new' }]]) {
    assert.deepEqual(scope({ workspaces }), { workspaceIds: ['a'], status: 'findScopeChanged' })
  }
  assert.deepEqual(scope({ workspaces: [] }), { workspaceIds: [], status: 'findScopeChanged' })
  assert.equal(checked.size, 2)
})

test('按工作区、文件、行去重，不混淆同名项目与区分大小写的路径', () => {
  const first = { workspaceId: '1', id: 'x', line: 1, path: 'C:\\Repo\\AGENTS.md' }
  const also = { ...first, id: 'y', workspaceId: '2', path: 'c:/repo/agents.md' }
  const groups = groupHits([first, first, also, { ...first, line: 2 }, { ...also, path: '/a' }, { ...also, path: '/A' }])
  assert.deepEqual([...groups.keys()], ['1', '2'])
  assert.equal(groups.get('1').length, 1)
  assert.deepEqual([...groups.get('1')[0].lines.values()], [first, { ...first, line: 2 }])
  assert.deepEqual(groups.get('2').map(f => f.path), ['/a', '/A'])
})

test('坐标为一基 UTF-16；精确位置优先，保留空格、标点和 Unicode 大小写语义', () => {
  const query = ' Ab.*[](?)+^${}|\\ '
  const prefix = '旧行\n\nİ🧭'
  const text = prefix + query.toLowerCase() + query
  const hit = { line: 3, column: 4 }
  assert.deepEqual(locateHit(hit, text, query, false), { start: prefix.length, end: prefix.length + query.length })
  assert.deepEqual(locateHit(hit, text, query, true), { start: prefix.length + query.length, end: text.length })
  assert.deepEqual(locateHit({ line: 2, column: 1 }, 'K\nk', 'K', false), { start: 2, end: 3 })
  assert.equal(locateHit({ line: 2, column: 1 }, 'K\nk', 'K', true), null)
  assert.deepEqual(locateHit({ line: 1, column: 2 }, 'a🧭b🧭', '🧭'), { start: 1, end: 3 })
})

test('仅在失效后有唯一匹配时重定位，禁止猜测、跨行错位及重叠歧义', () => {
  const stale = { line: 99, column: 1 }
  assert.deepEqual(locateHit(stale, '前文\n🦊abc', 'aBc'), { start: 5, end: 8 })
  assert.deepEqual(locateHit(stale, 'x🧭x', '🧭'), { start: 1, end: 3 })
  assert.equal(locateHit(stale, '没有结果', 'x'), null)
  assert.equal(locateHit(stale, 'hit hit', 'hit'), null)
  assert.equal(locateHit(stale, 'AAA', 'aa'), null)
  assert.equal(locateHit(stale, '🧭🧭🧭', '🧭🧭'), null)
  assert.equal(locateHit({ line: 1, column: 3 }, 'a\nx\nx', 'x'), null)
  assert.equal(locateHit({ line: 0, column: 1 }, 'x', 'x'), null)
  assert.equal(locateHit({ line: 1, column: 0 }, 'x', 'x'), null)
})

test('版本或草稿已变时，同一坐标的重复命中也不可信；只有唯一匹配才能重新定位', () => {
  const hit = { line: 1, column: 1, version: 'v1' }
  const text = 'TODO new\nTODO old'
  assert.deepEqual(locateHit(hit, text, 'TODO', false, true), { start: 0, end: 4 })
  assert.equal(locateHit(hit, text, 'TODO', false, false), null)
  assert.equal(locateHit(hit, 'todo new\nTODO old', 'TODO', false, false), null)
  assert.deepEqual(locateHit(hit, 'todo new\nTODO old', 'TODO', true, false), { start: 9, end: 13 })
  assert.equal(locateHit(hit, '🧭🧭🧭', '🧭🧭', true, false), null)
  assert.deepEqual(locateHit(hit, '🧭\nTODO old', 'TODO', false, false), { start: 3, end: 7 })
})

test('查询验证与检索限制一致；双语标签占位符一致', () => {
  for (const query of [null, '', '   ', 'a\nb', 'a\r', 'a\0b', '\ud800', '\udfff', 'x'.repeat(257)]) {
    assert.equal(validFindQuery(query), false)
    assert.equal(locateHit({ line: 1, column: 1 }, 'test', query), null)
  }
  assert.ok(validFindQuery('🧭'.repeat(128)))
  for (const [zh, en] of Object.values(findLabels)) {
    assert.ok(zh && en)
    assert.deepEqual(zh.match(/\{\w+\}/g), en.match(/\{\w+\}/g))
  }
})

const request = { workspaceIds: ['w'], scopeKeys: ['a'.repeat(64)], query: 'Test', caseSensitive: false }

function response(snippet, workspaceId = 'w', totalProjects = 1, done = true) {
  const hit = { workspaceId, id: 'file', name: 'AGENTS.md', path: '/p/AGENTS.md', version: 'v', line: 1, column: 1, snippet }
  return { done, hits: [hit], skipped: [], limited: false, limit: null,
    stats: { projects: totalProjects, totalProjects, files: done ? 1 : 4, bytes: snippet.length, hits: 1, skipped: 0, duplicates: 0 } }
}

test('与主机按页同步：保留命中原对象、跳过原因、限制和累计统计，正常完成不重复取消', async () => {
  const files = Array.from({ length: 5 }, (_, i) => ({ id: String(i), workspaceId: 'w', path: `/p/${i}/AGENTS.md`,
    scope: 'project', name: 'AGENTS.md', size: 4, status: i === 1 ? 'unavailable' : 'exists', reason: 'ACCESS_DENIED' }))
  const text = 'test\n'.repeat(205)
  files[4].size = text.length
  const group = { workspaceId: 'w', path: '/p', scopeKey: request.scopeKeys[0], files }
  const api = searchEndpoints({
    indexProjects: () => [group], describeProject: () => group,
    read: (_, id) => ({ ...files[id], text: id === '4' ? text : 'TEST', version: 'v' }),
  })
  const calls = [], states = []
  const runner = createFindRunner()
  await runner.run((name, input) => { calls.push(name); return api[name](input) }, request, value => states.push(value))
  runner.cancel()
  assert.deepEqual(calls, ['searchStart', 'searchNext', 'searchNext'])
  assert.deepEqual(states.map(state => state.running), [true, true, false])
  const [, first, final] = states
  assert.equal(first.hits.length, 3)
  assert.equal(first.hits[0], final.hits[0])
  assert.equal(final.skipped[0].reason, 'ACCESS_DENIED')
  assert.equal(final.limit, 'hits')
  assert.equal(final.stats.hits, 200)
  assert.equal(final.hits.length, 200)
  assert.deepEqual(locateHit(final.hits.at(-1), text, request.query), { start: 980, end: 984 })
})

test('启动中取消或卸载：迟到的令牌只释放，不读取文件；取消 RPC 失败也不发布旧状态', async () => {
  const runner = createFindRunner(), start = Promise.withResolvers(), calls = [], states = []
  const pending = runner.run((endpoint, input) => {
    calls.push([endpoint, input])
    if (endpoint === 'searchStart') return start.promise
    throw new Error('offline')
  }, request, value => states.push(value))
  runner.cancel(); runner.cancel()
  start.resolve({ token: 'old' })
  await pending
  assert.deepEqual(calls, [['searchStart', request], ['searchCancel', { token: 'old' }]])
  assert.deepEqual(states, [{ running: true }])
})

test('翻页期间重新搜索：立即释放旧令牌，忽略迟到的结果或错误', async () => {
  for (const reject of [false, true]) {
    const runner = createFindRunner(), calls = [], states = []
    const waiting = Promise.withResolvers(), page = Promise.withResolvers()
    const call = (name, input) => {
      if (name === 'searchStart') return { token: input.query }
      calls.push([name, input.token])
      if (name === 'searchCancel') return { cancelled: true }
      if (input.token === 'Test') { waiting.resolve(); return page.promise }
      return response('new')
    }
    const accept = value => states.push(value)
    const previous = runner.run(call, request, accept)
    await waiting.promise
    await runner.run(call, { ...request, query: 'new' }, accept)
    if (reject) page.reject(new Error('stale'))
    else page.resolve(response('Test old', 'w', 1, false))
    await previous
    assert.deepEqual(calls, [['searchNext', 'Test'], ['searchCancel', 'Test'], ['searchNext', 'new']])
    assert.equal(states.length, 3)
    assert.deepEqual(states.at(-1).hits.map(hit => hit.snippet), ['new'])
  }
})

test('混合错误移除已显示的结果，仅保留此次选中的失效、失联项目 ID', async () => {
  const states = []
  let first = true
  await createFindRunner().run(name => {
    if (name === 'searchStart') return { token: 'id' }
    if (name === 'searchCancel') return
    if (first) { first = false; return response('Test old', 'a', 3, false) }
    throw { code: 'INVALID_FILE', details: { changedWorkspaceIds: ['outside', 'b', 'b'], unavailableWorkspaceIds: ['a', 'outside'] } }
  }, { ...request, workspaceIds: ['a', 'b', 'c'], scopeKeys: ['a', 'b', 'c'].map(id => id.repeat(64)) }, value => states.push(value))
  assert.deepEqual(states[1].hits.map(hit => hit.snippet), ['Test old'])
  assert.deepEqual(states.at(-1), { error: 'findScopeChanged', changedWorkspaceIds: ['b'], unavailableWorkspaceIds: ['a'] })
})

test('翻页失败、过期与权限拒绝：清理令牌并给出安全的界面提示', async () => {
  for (const [code, label] of [['CANCELLED', 'findExpired'], ['INVALID_FILE', 'findScopeChanged'], ['ACCESS_DENIED', 'ACCESS_DENIED'], ['other', 'findFailed']]) {
    const states = [], calls = []
    await createFindRunner().run(name => {
      calls.push(name)
      if (name === 'searchStart') return { token: 'id' }
      if (name === 'searchNext') throw { code, message: 'sensitive' }
    }, request, value => states.push(value))
    assert.deepEqual(calls, ['searchStart', 'searchNext', 'searchCancel'])
    assert.deepEqual(states.at(-1), { error: label })
  }
})
