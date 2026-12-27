import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileDoc, payload } from '../ui/model.js'
import { createDrafts, MAX_DRAFTS } from '../ui/drafts.js'
import { sourceKey, createReuseReader, reuseChange, reuseDifference, reuseGroups, reuseLabels, reusePages,
  reusePlan, reuseTargetIssue, sameFile, undoReuse } from '../ui/reuse.js'

function fixture() {
  const target = { id: 'a', workspaceId: 'A', path: 'D:\\repo\\AGENTS.md', scope: 'project', status: 'exists' }
  const source = { ...target, id: 'b', workspaceId: 'B', path: 'D:\\other\\AGENTS.md' }
  const local = { id: 'c', path: 'D:\\work\\CLAUDE.md', scope: 'project', status: 'exists' }
  const global = { id: 'g', path: 'D:\\.agents\\AGENTS.md', scope: 'global', status: 'exists' }
  const shared = { ...target, id: 'shared', workspaceId: 'B', path: 'd:/REPO/agents.md' }
  const files = [global, local, { ...local, id: 'missing', status: 'missing' }]
  const workspaces = [
    { workspaceId: 'A', title: '同名', path: 'D:\\repo', files: [target] },
    { workspaceId: 'B', title: '同名', path: 'D:\\other', files: [source, shared,
      { ...source, id: 'private', status: 'unavailable' }, { ...local, id: 'wrong-scope' }] },
    { workspaceId: 'X', path: 'D:\\gone', projectIssue: 'unavailable', files: [] },
  ]
  const listing = { cwd: 'D:\\work', workspaces, files }
  const doc = { ...fileDoc({ ...target, version: 'base', text: 'saved' }, 's'), text: '草稿', proposal: 'token' }
  const value = { ...source, text: '来源\n', version: 'v' }
  return { doc, listing, sessionId: 's', local, global, value, shared }
}

test('只列出已有且可用的来源；区分同名工作区；当前项目登记后不重复', () => {
  const { listing } = fixture()
  const rows = (library, session) => reuseGroups(library, session).map(g => [g.key, ...g.files.map(f => f.id)])
  assert.deepEqual(rows(listing, 's'), [['global', 'g'], ['session:D:\\work', 'c'], ['workspace:A', 'a'], ['workspace:B', 'b', 'shared']])
  assert.deepEqual(rows(listing, null), [['global', 'g'], ['workspace:A', 'a'], ['workspace:B', 'b', 'shared']])
  assert.deepEqual(rows({ ...listing, cwd: 'D:/other' }, 's'), [['global', 'g'], ['workspace:B', 'b', 'shared'], ['workspace:A', 'a']])
  assert.equal(listing.workspaces[1].files.length, 4)
})

test('相同路径和相同正文分别判定；Windows 上级共享文件不按工作区 ID 区分', async () => {
  const { doc, shared, value, ...rest } = fixture()
  assert.equal(sameFile(doc.file, shared), true)
  assert.equal(sameFile({ id: 'x', path: '/Repo/A' }, { id: 'y', path: '/repo/A' }), false)
  assert.equal(reusePlan(doc, { ...shared, text: doc.text }).issue, 'reuseSame')
  assert.equal(reusePlan(doc, { ...value, text: doc.text }).issue, 'reuseEqual')
  assert.equal(reusePlan(doc, { ...value, text: doc.file.text }).issue, undefined)
  assert.equal(reusePlan(doc, { ...value, text: '  \n' }).issue, 'reuseBlank')
  const reader = createReuseReader()
  let calls = 0
  const context = { doc, ...rest, call: () => { calls++ } }
  for (const id of ['a', 'shared']) assert.deepEqual(await reader.read(context, id), { error: 'reuseSame' })
  for (const id of ['unlisted', 'D:\\other\\AGENTS.md', 'missing', 'private', 'wrong-scope']) {
    assert.deepEqual(await reader.read(context, id), { error: 'reuseLost' })
  }
  assert.equal(calls, 0)
})

test('只有只读 RPC；工作区和会话选择器不混用，不向服务发送路径、版本或草稿', async () => {
  const data = fixture()
  const reader = createReuseReader(), calls = []
  for (const file of [data.value, data.local, data.global]) {
    const result = { ...file, text: 'ok', version: 'v' }
    const call = (...args) => { calls.push(args); return result }
    assert.deepEqual(await reader.read({ ...data, call }, file.id), { file: result })
  }
  assert.deepEqual(calls, [
    ['readProjectFile', { workspaceId: 'B', id: 'b' }],
    ['readFile', { sessionId: 's', id: 'c' }], ['readFile', { sessionId: 's', id: 'g' }],
  ])
})

test('合入前要求来源 ID、路径、版本和正文全部匹配；失败不复用旧值、不泄漏服务端报错', async () => {
  const data = fixture(), reader = createReuseReader()
  const { value } = data
  const verify = call => reader.read({ ...data, call }, value.id, value)
  assert.deepEqual(await verify(() => value), { file: value })
  for (const patch of [{ id: 'x' }, { workspaceId: 'X' }, { path: '/changed' }, { version: null }, { version: 2 }, { status: 'missing' }]) {
    assert.deepEqual(await verify(() => ({ ...value, ...patch })), { error: 'reuseLost' })
  }
  for (const patch of [{ text: 'changed' }, { version: 'v2' }]) {
    assert.deepEqual(await verify(() => ({ ...value, ...patch })), { error: 'reuseChanged' })
  }
  assert.deepEqual(await verify(() => { throw { code: 'STALE_VERSION' } }), { error: 'reuseChanged' })
  assert.deepEqual(await verify(() => { throw { code: 'ACCESS_DENIED' } }), { error: 'ACCESS_DENIED' })
  assert.deepEqual(await verify(() => { throw { code: 'FILE_ACCESS_DENIED' } }), { error: 'FILE_ACCESS_DENIED' })
  assert.deepEqual(await verify(() => { throw new Error('secret') }), { error: 'INTERNAL' })
})

test('快速切换、关页、失效选择都取消旧请求；迟到响应和迟到异常均被忽略', async () => {
  const data = fixture(), reader = createReuseReader()
  const first = Promise.withResolvers(), second = Promise.withResolvers(), last = Promise.withResolvers()
  const a = reader.read({ ...data, call: () => first.promise }, 'b')
  const b = reader.read({ ...data, call: () => second.promise }, 'c')
  const c = reader.read({ ...data, call: () => last.promise }, 'b', data.value)
  first.resolve(data.value); second.reject({ code: 'TOO_LARGE' })
  assert.equal(await a, null); assert.equal(await b, null)
  reader.cancel(); last.resolve(data.value)
  assert.equal(await c, null)
  const pending = reader.read({ ...data, call: () => data.value }, 'b')
  assert.deepEqual(await reader.read(data, 'absent'), { error: 'reuseLost' })
  assert.equal(await pending, null)
})

test('会话、项目或目标状态已变则阻止复用；仅允许已进入编辑的待创建文件', () => {
  const { doc, local, listing, sessionId } = fixture()
  assert.equal(reuseTargetIssue(doc, listing, 'other'), null)
  assert.equal(reuseTargetIssue(fileDoc(local, sessionId), listing, 'other'), 'sessionChanged')
  assert.equal(reuseTargetIssue(doc, { ...listing, workspaces: [] }, sessionId), 'workspaceChanged')
  assert.equal(reuseTargetIssue({ ...doc, file: { ...doc.file, path: '/wrong' } }, listing, sessionId), 'INVALID_FILE')
  const missing = fileDoc({ ...listing.files[2], version: null, text: '' }, sessionId)
  assert.equal(reuseTargetIssue(missing, listing, sessionId), 'INVALID_FILE')
  assert.equal(reuseTargetIssue({ ...missing, editing: true }, listing, sessionId), null)
  listing.files[2].status = 'exists'
  assert.equal(reuseTargetIssue({ ...missing, editing: true }, listing, sessionId), 'STALE_VERSION')
})

test('复用遵守草稿容量；满额时不丢失旧草稿，撤销后还原原文与版本', () => {
  const { doc, value } = fixture(), shelf = createDrafts()
  const others = Array.from({ length: MAX_DRAFTS }, (_, n) => ({ ...doc, file: { ...doc.file, path: '/dir/' + n } }))
  for (const other of others) assert.ok(shelf.track(other))
  const change = reuseChange(doc, value, 'replace', true)
  assert.equal(shelf.track(change.after), false)
  assert.deepEqual([...shelf.entries.values()], others)
  shelf.forget(others[0]); shelf.track(doc)
  assert.ok(shelf.track(change.after))
  assert.ok(shelf.track(undoReuse(shelf.get(doc), change)))
  assert.equal(shelf.get(doc), doc)
})

test('追加只补足必要的段落间隔，不裁剪正文和尾部换行', () => {
  const { doc, value } = fixture()
  for (const [before, after, expected] of [
    ['', 'a\n', 'a\n'], ['b', 'a', 'b\n\na'], ['b\n', 'a', 'b\n\na'],
    ['b\n', '\na', 'b\n\na'], ['b\n\n\n', ' a\n', 'b\n\n\n a\n'], ['b', '\n\na', 'b\n\na'],
  ]) assert.equal(reusePlan({ ...doc, text: before }, { ...value, text: after }).append, expected)
})

test('替换需明确确认，撤销仅恢复本次操作生成的草稿，不覆盖后续编辑或切换后的文档', () => {
  const { doc, value } = fixture()
  Object.freeze(doc); Object.freeze(value)
  assert.equal(reuseChange(doc, value, 'replace'), null)
  assert.equal(reuseChange(doc, value, 'save', true), null)
  for (const action of ['append', 'replace']) {
    const change = reuseChange(doc, value, action, true)
    assert.equal(change.after.file, doc.file)
    assert.equal(change.after.proposal, 'token')
    assert.deepEqual(payload(change.after), { workspaceId: 'A', id: 'a', version: 'base',
      text: action === 'append' ? '草稿\n\n来源\n' : '来源\n' })
    assert.equal(undoReuse(change.after, change), doc)
    assert.equal(undoReuse({ ...change.after, text: 'later' }, change), null)
    assert.equal(undoReuse({ ...change.after, file: value }, change), null)
  }
})

test('按 UTF-8 字节拦截过大来源和超限追加，允许独立替换，拒绝无效字符', () => {
  const { doc, value } = fixture()
  const full = { ...value, text: '🚀'.repeat(262144) }
  const plan = reusePlan(doc, full)
  assert.equal(plan.appendIssue, 'reuseLong')
  assert.equal(reuseChange(doc, full, 'append'), null)
  assert.equal(reuseChange(doc, full, 'replace', true).after.text, full.text)
  assert.equal(reusePlan(doc, { ...value, text: full.text + '!' }).issue, 'TOO_LARGE')
  for (const text of ['\ud800', 'a\0']) assert.equal(reusePlan(doc, { ...value, text }).issue, 'INVALID_TEXT')
})

test('按草稿到来源的方向统计真正的行数，相邻增删合为一处，保留末行换行差异', () => {
  const diff = reuseDifference('ab\ncd\nef\nlast', 'xx\nyy\nzz\nef\nlast\n')
  assert.deepEqual([diff.add, diff.del, diff.total], [4, 3, 2])
  assert.deepEqual(diff.parts.filter(p => p.start).map(p => p.hunk), [0, 1])
  assert.deepEqual(diff.parts.filter(p => p.kind !== 'context').map(p => p.hunk), [0, 0, 1, 1])
  assert.deepEqual(reuseDifference('x', 'x'), { parts: [], add: 0, del: 0, total: 0 })
  assert.equal(reuseDifference('', '\n\nx').add, 3)
  assert.equal(reuseDifference('x\ny\n', '').del, 2)
})

test('大差异降级分页，长行、代理对和大量空行不会导致丢字或拆开代理对', () => {
  assert.equal(reuseDifference('a', 'b'.repeat(300000)), null)
  assert.equal(reuseDifference('', '\n'.repeat(30001)), null)
  assert.equal(reuseDifference('abc\n'.repeat(600), 'def\n'.repeat(600)), null)
  for (const text of ['', 'x'.repeat(8191) + '🚀', '\n'.repeat(50000), '汉字\n'.repeat(10000)]) {
    const pages = reusePages(text)
    assert.ok(pages.every(page => page.isWellFormed() && page.length <= 8192))
    assert.equal(pages.join(''), text)
  }
})

test('中英文标签齐全，动态参数一致', () => {
  for (const [key, [zh, en]] of Object.entries(reuseLabels)) {
    assert.ok(zh && en, key)
    const tokens = text => (text.match(/\{\w+\}/g) || []).sort()
    assert.deepEqual(tokens(zh), tokens(en), key)
  }
})

test('复用来源绑定入口身份与可用性，不因无关批次改变而失效', () => {
  const { listing, value } = fixture()
  const find = data => reuseGroups(data, 's').flatMap(group => group.files).find(item => item.id === value.id)
  const key = sourceKey(find(listing))
  assert.equal(key, sourceKey(value))
  assert.equal(key, sourceKey(find({ ...listing, workspaces: listing.workspaces.slice(0, 2) })))
  for (const field of ['workspaceId', 'scope', 'id', 'path', 'status']) assert.notEqual(key, sourceKey({ ...value, [field]: 'changed' }))
  assert.notEqual(key, sourceKey(undefined))
})
