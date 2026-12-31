import assert from 'node:assert/strict'
import test from 'node:test'
import { MAX_FILE_BYTES } from '../lib/format.js'
import { searchEndpoints } from '../lib/search.js'
import { createFindRunner, searchSummary } from '../ui/find.js'
import { searchPages } from '../ui/search-pages.js'

const input = { workspaceIds: ['a'], query: 'ab' }
const many = { ...input, workspaceIds: ['a', 'b', 'c', 'd', 'e'] }
const hit = (id = 'one', workspaceId = 'a') => ({ id, workspaceId, path: `/p/${id}/AGENTS.md`,
  name: 'AGENTS.md', version: 'v', line: 1, column: 1, snippet: 'AB' })
const page = (stats = {}, hits = [hit()], skipped = [], done = true) => ({ done, limited: false, limit: null, hits, skipped,
  stats: { projects: 1, totalProjects: 1, files: 1, bytes: 2, hits: hits.length, skipped: skipped.length, duplicates: 0, ...stats } })
const first = () => page({ files: 4 }, [hit()], [], false)
const second = () => page({ files: 5, bytes: 4, hits: 2 }, [hit('two')])

test('错误页清空已显示的命中，只取消一次，不重试重复页或继续获取新页', async () => {
  for (const bad of [first(), null, {}, page({ files: 4, hits: 1 }, [], [], false),
    page({ files: 5, hits: 2, bytes: 4 }, [hit('two', 'other')]), { ...second(), hits: ['bad'] }]) {
    const calls = [], states = [], pages = [first(), bad]
    const runner = createFindRunner()
    await runner.run((name, args) => {
      calls.push(name)
      if (name === 'searchStart') return { token: 'job' }
      assert.equal(args.token, 'job')
      if (name === 'searchNext') return pages.shift()
      throw new Error('private cancellation error')
    }, input, value => states.push(value))
    runner.cancel()
    assert.deepEqual(calls, ['searchStart', 'searchNext', 'searchNext', 'searchCancel'])
    assert.equal(states.length, 3)
    assert.equal(states[1].hits[0].snippet, 'AB')
    assert.deepEqual(states[2], { error: 'findIncomplete' })
  }
})

test('累计数据不得越界、回退、漏报、跳批或提前宣告完成', () => {
  for (const stats of [{ projects: 0 }, { projects: 2 }, { totalProjects: 0 }, { files: 0 }, { files: 5 },
    { bytes: 1 }, { bytes: 1.5 }, { bytes: MAX_FILE_BYTES + 1 }, { hits: 0 }, { skipped: 1 }, { duplicates: -1 }]) {
    assert.equal(searchPages(input)(page(stats)), null, JSON.stringify(stats))
  }
  for (const patch of [{ done: false }, { done: 1 }, { limited: true }, { limit: undefined },
    ...['bytes', 'hits', 'files', 'unknown'].map(limit => ({ limited: true, limit }))]) {
    assert.equal(searchPages(input)({ ...page(), ...patch }), null)
  }
  for (const stats of [{ files: 3 }, { bytes: 0 }, { bytes: 3 }, { hits: 1 }, { duplicates: 1 }]) {
    const receive = searchPages(input), next = second()
    assert.ok(receive(first()))
    Object.assign(next.stats, stats)
    assert.equal(receive(next), null)
    assert.equal(receive(second()), null)
  }
  for (const [projects, done] of [[1, false], [4, true], [5, true]]) {
    assert.equal(searchPages(many)(page({ projects, totalProjects: 5 }, [hit()], [], done)), null)
  }
})

test('仅接收当前批次内未结束的项目，排队与换批均不得倒退，完成后拒绝重放', () => {
  const batch = page({ projects: 4, totalProjects: 5, files: 4 }, [hit('1', 'b')], [], false)
  const drain = page({ projects: 4, totalProjects: 5, files: 5, bytes: 4, hits: 2 }, [hit('2', 'c')], [], false)
  const finish = page({ projects: 5, totalProjects: 5, files: 6, bytes: 6, hits: 3 }, [hit('3', 'e')])
  for (const workspaceId of ['a', 'e', 'outside']) {
    const receive = searchPages(many)
    assert.ok(receive(batch))
    assert.equal(receive({ ...drain, hits: [hit('2', workspaceId)] }), null)
  }
  for (const workspaceId of ['a', 'd', 'e']) {
    const receive = searchPages(many)
    assert.ok(receive(batch))
    assert.ok(receive(drain))
    const result = receive({ ...finish, hits: [hit('3', workspaceId)] })
    if (workspaceId === 'e') assert.deepEqual(result.hits.map(h => h.workspaceId), ['b', 'c', 'e'])
    else assert.equal(result, null)
    assert.equal(receive(finish), null)
  }
})

test('选择器、版本、行序及去重保持一致，不将多余的回包字段交给编辑器', () => {
  for (const patch of [{ id: '' }, { path: null }, { name: {} }, { workspaceId: 'other' }, { version: 4 },
    { version: 'x'.repeat(4097) }, { workspaceTitle: {} }, { column: 0 }, { line: 1.2 }, { line: 2 }]) {
    assert.equal(searchPages(input)(page({}, [{ ...hit(), ...patch }])), null)
  }
  for (const patch of [{ line: 1 }, { version: 'v2' }, { path: '/moved' }, { name: 'CLAUDE.md' }, { workspaceTitle: 'other' }]) {
    assert.equal(searchPages(input)(page({ bytes: 5 }, [hit(), { ...hit(), line: 2, ...patch }])), null)
  }
  for (const patch of [{ id: 'one' }, { path: hit().path }]) {
    const receive = searchPages(input)
    assert.ok(receive(first()))
    assert.equal(receive({ ...second(), hits: [{ ...hit('two'), ...patch }] }), null)
  }
  const receive = searchPages(input)
  const raw = first()
  Object.assign(raw.hits[0], { scope: 'global', text: 'private', sessionId: 'other', range: { start: 7 } })
  raw.stats.extra = 'private'
  const initial = receive(raw)
  raw.hits[0].id = 'altered'; raw.stats.bytes = 400
  const final = receive(second())
  assert.equal(initial.hits.length, 1)
  assert.equal(initial.hits[0], final.hits[0])
  assert.equal(initial.hits[0].id, 'one')
  assert.deepEqual(initial.hits[0].range, { start: 0, end: 2 })
  for (const key of ['scope', 'text', 'sessionId']) assert.ok(!Object.hasOwn(initial.hits[0], key))
  assert.deepEqual(initial.stats, first().stats)
})

test('项目未能探测、无标识候选和文件跳过分别计数；未知原因或同文件重复出现均拒绝', () => {
  const file = { workspaceId: 'a', id: 'denied', path: '/denied', reason: 'ACCESS_DENIED' }
  const project = { workspaceId: 'a', reason: 'IO_ERROR' }
  const invalid = { ...project, reason: 'INVALID_FILE' }
  for (const skip of [null, project, { ...file, reason: 'private' }, { ...file, workspaceId: 'b' },
    { ...file, id: undefined }, { ...file, path: hit().path }, { ...file, id: hit().id }]) {
    assert.equal(searchPages(input)(page({ files: 2 }, [hit()], [skip])), null)
  }
  assert.equal(searchPages(input)(page({}, [hit()], [file])), null)
  assert.equal(searchPages(input)(page({ files: 2 }, [hit()], [invalid, invalid])), null)
  const mixed = searchPages(input)(page({ files: 2 }, [hit()], [invalid, file]))
  assert.deepEqual(searchSummary(mixed), { label: 'findStats', files: 1, empty: null, partial: true })
  for (const [files, skips, expected] of [[0, [], 'findNoFiles'], [0, [project], 'findNoChecks'],
    [1, [file], 'findNoChecks'], [1, [], 'findNone'], [2, [file], 'findNone']]) {
    const result = searchPages(input)(page({ files, bytes: 0 }, [], skips))
    assert.equal(searchSummary(result).empty, expected)
    assert.equal(searchSummary({ ...result, running: true }).empty, null)
  }
  assert.deepEqual(searchSummary({ stats: { files: 4, hits: 200 }, limit: 'hits', skipped: [] }), { label: 'findHitStats' })
})

test('片段校验对齐行列、大小写、UTF-8 字节、两侧截取边界和一行一处的规则', () => {
  const check = (patch, bytes = 200, req = input) => searchPages(req)(page({ bytes }, [{ ...hit(), ...patch }]))
  for (const patch of [{ column: 2 }, { line: 60000 }, { snippet: 'ab\n' }, { snippet: 'ab\0' },
    { snippet: '\ud800ab' }, { snippet: 'ac' }, { snippet: 'ab' + 'x'.repeat(49) },
    { snippet: 'ab' + 'x'.repeat(49) + '…' }, { column: 50, snippet: 'x'.repeat(49) + 'ab' },
    { column: 4, snippet: 'ab ab' }]) assert.equal(check(patch), null)
  assert.equal(check({}, 2, { ...input, caseSensitive: true }), null)
  assert.equal(check({ snippet: '你ab', column: 2 }, 4), null)
  assert.ok(check({ snippet: '你ab', column: 2 }, 5))
  assert.equal(searchPages(input)(page({ bytes: 4 }, [hit(), { ...hit(), line: 2 }])), null)
  assert.ok(searchPages(input)(page({ bytes: 5 }, [hit(), { ...hit(), line: 2 }])))
})

test('真实主机裁切与高亮一致：原文省略号、两端代理对、字面标点和最长关键词', async () => {
  for (const query of ['…', '🧭', '[*]$', 'K', '界'.repeat(256)]) {
    const matched = query === 'K' ? 'K' : query
    const sides = ['', 'a'.repeat(48), 'a'.repeat(49), '🦊' + 'a'.repeat(47), 'aa🦊' + 'a'.repeat(47)]
    const rows = sides.flatMap(left => sides.map(right => left + matched + [...right].reverse().join('')))
    const text = rows.join('\n')
    const file = { ...hit(), scope: 'project', size: Buffer.byteLength(text), status: 'exists' }
    const group = { workspaceId: 'a', path: '/p', scopeKey: 'a'.repeat(64), files: [file] }
    const api = searchEndpoints({ indexProjects: () => [group], describeProject: () => group, read: () => ({ ...file, text }) })
    const req = { ...input, scopeKeys: [group.scopeKey], query }
    const result = searchPages(req)(await api.searchNext(await api.searchStart(req)))
    assert.equal(result.hits.length, rows.length)
    for (const { snippet, range: { start, end }, line, column } of result.hits) {
      assert.equal(snippet.slice(start, end), matched)
      assert.equal(rows[line - 1].indexOf(matched), column - 1)
      assert.equal(start, column > 49 && snippet.startsWith('…') ? 1 + snippet.slice(1).indexOf(matched) : snippet.indexOf(matched))
    }
  }
})
