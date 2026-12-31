import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileFormat, MAX_FILE_BYTES } from '../lib/format.js'
import { fileDoc, payload, reviewed } from '../ui/model.js'
import { reviewProblem } from '../ui/review.js'
import { createDrafts, keepReuse, listingTarget, MAX_DRAFTS, openEntry } from '../ui/drafts.js'
import { alreadyAppended, sourceKey, createReuseReader, reuseChange, reuseDifference, reuseGroups, reuseLabels, reusePages,
  reusePlan, reuseStatus, reuseTargetIssue, sameFile, undoReuse } from '../ui/reuse.js'

const readResult = (entry, text, version = 'v') => ({ ...entry, text, version, size: Buffer.byteLength(text), format: fileFormat(text) })

function fixture() {
  const target = { id: 'a', workspaceId: 'A', name: 'AGENTS.md', directory: 'D:\\repo', path: 'D:\\repo\\AGENTS.md', scope: 'project', status: 'exists' }
  const source = { ...target, id: 'b', workspaceId: 'B', directory: 'D:\\other', path: 'D:\\other\\AGENTS.md' }
  const local = { id: 'c', name: 'CLAUDE.md', directory: 'D:\\work', path: 'D:\\work\\CLAUDE.md', scope: 'project', status: 'exists' }
  const global = { id: 'g', name: 'AGENTS.md', directory: 'D:\\.agents', path: 'D:\\.agents\\AGENTS.md', scope: 'global', status: 'exists' }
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
  const value = readResult(source, '来源\n')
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
    const result = readResult(file, 'ok')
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

test('来源格式不完整时不预览，确认时同文同版本但原始字节改变也不能复用', async () => {
  const data = fixture(), reader = createReuseReader(), { value, doc } = data
  const before = structuredClone(doc)
  const read = (patch, preview) => reader.read({ ...data, call: async () => ({ ...value, ...patch }) }, value.id, preview)
  for (const patch of [{ size: undefined }, { size: value.size - 1 }, { format: null }, { text: '来源\r' },
    { format: { ...value.format, finalNewline: false } }, { format: { ...value.format, mixed: '?' } }]) {
    assert.deepEqual(await read(patch), { error: 'SNAPSHOT_INVALID' })
    assert.ok((await read(patch, value)).error)
  }
  for (const raw of ['来源\r', '来源\r\n', '\uFEFF来源\n']) {
    const patch = { size: Buffer.byteLength(raw), format: fileFormat(raw) }
    assert.equal((await read(patch)).file.text, value.text)
    assert.deepEqual(await read(patch, value), { error: 'reuseChanged' })
  }
  for (const patch of [{ name: 'CLAUDE.md' }, { directory: 'D:\\elsewhere' }, { version: 'v\0' }]) {
    assert.deepEqual(await read(patch), { error: 'reuseLost' })
  }
  assert.deepEqual(doc, before)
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

test('同一来源换项目或会话入口仍不能重复追加；重新读取必须核对所选入口', async () => {
  const data = fixture(), { doc, listing, value } = data
  const alias = { ...value, id: 'another', workspaceId: 'A', path: 'd:/OTHER/agents.md' }
  listing.workspaces[0].files.push(alias)
  const reader = createReuseReader(), calls = []
  const context = { ...data, groupKey: 'workspace:A', call: (...args) => { calls.push(args); return alias } }
  assert.deepEqual(await reader.read(context, alias.id, value), { error: 'reuseLost' })
  const preview = await reader.read(context, alias.id)
  assert.deepEqual(calls, [['readProjectFile', { workspaceId: 'A', id: alias.id }]])
  const { after } = reuseChange(doc, value, 'append')
  for (const entry of [value, preview.file, { ...value, id: 'session', workspaceId: undefined }]) {
    assert.equal(alreadyAppended(after, entry), true)
    const plan = reusePlan(after, entry)
    assert.equal(plan.appendIssue, 'reuseAlreadyAppended')
    assert.equal(plan.append, null)
    assert.equal(reuseChange(after, entry, 'append'), null)
    assert.equal(reuseChange(after, entry, 'replace', true).after.text, value.text)
  }
  assert.equal(alreadyAppended(after, null), false)
  assert.ok(reuseChange(after, { ...alias, version: 'v2' }, 'append'))
  const unix = { ...value, path: '/Repo/AGENTS.md' }
  const another = reuseChange(after, unix, 'append').after
  assert.ok(reuseChange(another, { ...unix, path: '/repo/AGENTS.md' }, 'append'))
})

test('追加记录随草稿保留；交替追加、撤销、编辑、替换和切换目标时不会串用', () => {
  const { doc, value, global } = fixture(), shelf = createDrafts()
  const other = readResult(global, '另一段')
  const first = reuseChange(doc, value, 'append')
  shelf.track(first.after)
  assert.equal(reuseChange(shelf.get(doc), value, 'append'), null)
  const second = reuseChange(first.after, other, 'append')
  assert.equal(reuseChange(second.after, value, 'append'), null)
  const restored = undoReuse(second.after, second)
  assert.equal(reuseChange(restored, value, 'append'), null)
  assert.ok(reuseChange(restored, other, 'append'))
  assert.ok(reuseChange(undoReuse(restored, first), value, 'append'))
  for (const next of [{ ...restored, text: '另行编辑' }, { ...restored, file: { ...doc.file, path: '/other' } },
    { ...restored, file: { ...doc.file, version: 'v2' } },
    reuseChange(restored, other, 'replace', true).after]) assert.ok(reuseChange(next, value, 'append'))
  assert.deepEqual(payload(second.after), { workspaceId: 'A', id: 'a', version: 'base', text: '草稿\n\n来源\n\n另一段' })
})

test('检查和切换到同版本的目标共享入口不会丢失追加记录，也不会借用原入口写入', async () => {
  const { doc, value, shared, sessionId } = fixture(), shelf = createDrafts()
  const target = readResult(doc.file, doc.file.text, 'base')
  const { after } = reuseChange({ ...doc, file: target }, value, 'append')
  const checked = reviewed(after, { change: 'update', before: target.text, after: after.text,
    size: Buffer.byteLength(after.text), format: fileFormat(after.text) })
  assert.equal(reuseChange(checked, value, 'append'), null)
  shelf.track(checked)
  const { next, issue } = await openEntry(shelf, shared, sessionId, () => readResult(shared, target.text, 'base'))
  assert.equal(issue, null)
  assert.equal(reuseChange(next, value, 'append'), null)
  assert.deepEqual(payload(next), { workspaceId: 'B', id: 'shared', version: 'base', text: after.text })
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

test('复用还原至上次读取的原文时，清除未保存提示，撤销仍可找回原建议草稿', () => {
  const { doc, value } = fixture()
  const shelf = createDrafts()
  for (const action of ['append', 'replace']) {
    const before = { ...doc, text: action === 'append' ? '' : doc.text }
    shelf.track(before)
    const change = reuseChange(before, { ...value, text: doc.file.text }, action, true)
    assert.equal(change.notice, 'reuseRestored')
    assert.equal(change.after.proposal, undefined)
    assert.ok(shelf.track(change.after))
    assert.equal(shelf.entries.size, 0)
    assert.equal(undoReuse(change.after, change), before)
    assert.equal(undoReuse(change.after, change).proposal, 'token')
    assert.equal(reuseChange(doc, value, action, true).notice, action === 'append' ? 'reuseAppendDone' : 'reuseReplaceDone')
  }
})

test('复用恢复原文后刷新同一入口或读取另一文件失败，仍能撤销；新版本和其他会话不能继承撤销', async () => {
  const { doc, value, listing } = fixture(), shelf = createDrafts()
  const before = { ...doc, file: readResult(doc.file, doc.file.text, 'base') }
  const change = reuseChange(before, { ...value, text: before.file.text }, 'replace', true)
  const active = change.after
  shelf.track(before); shelf.track(active)
  assert.equal(shelf.get(active), undefined)
  await assert.rejects(openEntry(shelf, value, 's', async () => { throw Error('offline') }), /offline/)
  assert.equal(listingTarget(shelf, listing, active), active)
  const { next } = await openEntry(shelf, active.file, 's', async () => structuredClone(active.file))
  assert.notEqual(next, active)
  assert.equal(keepReuse('reuse', active, next), true)
  assert.equal(keepReuse('edit', active, next), false)
  assert.equal(undoReuse(active, change), before)
  for (const patch of [{ sessionId: 'other' }, { editing: false }, { text: 'edited' }, { proposal: 'other' },
    ...[{ id: 'other' }, { workspaceId: 'other' }, { version: 'new' }, { path: '/other' },
      { size: 8, format: fileFormat('\uFEFFsaved') }].map(fields => ({ file: { ...next.file, ...fields } }))]) {
    assert.equal(keepReuse('reuse', active, { ...next, ...patch }), false)
  }
  const dirty = reuseChange(before, value, 'append').after
  shelf.track(dirty)
  assert.equal(keepReuse('reuse', dirty, listingTarget(shelf, listing, dirty)), true)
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

test('按目标 BOM、CRLF 和段落间隔分别预检追加和替换；正好 1 MiB 可用，多一字节拒绝', () => {
  const { doc, value } = fixture()
  doc.file.format = fileFormat('\uFEFFsaved\r\n')
  doc.text = 'a'
  const before = structuredClone(doc)
  // The source ends in LF. The target adds a BOM (3), a CR (1), and, for append, a + two CRLFs (5).
  for (const [delta, appendOK, replaceOK] of [[-5, true, true], [-4, false, true], [0, false, true], [1, false, false]]) {
    const source = { ...value, format: fileFormat('x\n'), text: 'x'.repeat(MAX_FILE_BYTES - 9 + delta) + '🙂\n' }
    const plan = reusePlan(doc, source)
    assert.equal(plan.replaceBytes, MAX_FILE_BYTES + delta)
    assert.equal(plan.appendBytes, MAX_FILE_BYTES + 5 + delta)
    assert.equal(plan.appendIssue, appendOK ? null : 'reuseLong')
    assert.equal(plan.replaceIssue, replaceOK ? null : 'reuseReplaceLong')
    for (const [action, ok] of [['append', appendOK], ['replace', replaceOK]]) {
      assert.equal(typeof plan[action] === 'string', ok)
      const change = reuseChange(doc, source, action, true)
      assert.equal(!!change, ok)
      if (change) assert.equal(reviewProblem(change.after), null)
    }
  }
  assert.deepEqual(doc, before)
})

test('混合换行按目标行号还原；正文开头的 U+FEFF 与编码标记分别计费', () => {
  const { doc, value } = fixture()
  doc.file.format = fileFormat('a\r\nb\nc\r')
  doc.text = '甲'
  const source = { ...value, text: '\uFEFF中\n🚀\n' }
  const plan = reusePlan(doc, source)
  assert.equal(plan.replaceBytes, Buffer.byteLength('\uFEFF\uFEFF中\r\n🚀\n'))
  assert.equal(plan.appendBytes, Buffer.byteLength('甲\r\n\n\uFEFF中\r🚀\r\n'))
  assert.equal(plan.replace, source.text)
  assert.equal(plan.append, '甲\n\n' + source.text)
  const full = { ...value, text: '\uFEFF' + 'x'.repeat(MAX_FILE_BYTES - 5) }
  assert.equal(reusePlan(doc, full).replaceBytes, MAX_FILE_BYTES + 1)
  assert.equal(reuseChange(doc, full, 'replace', true), null)
})

test('无效或超长的目标草稿不能追加，仍可明确替换并撤销；不猜测旧主机的格式', () => {
  const { doc, value } = fixture()
  const legacy = reusePlan(doc, value)
  assert.equal(legacy.appendBytes, undefined)
  assert.equal(legacy.replaceBytes, undefined)
  assert.equal(legacy.replace, value.text)
  doc.file.format = fileFormat('')
  for (const text of ['bad\0', '\uD800', 'a'.repeat(MAX_FILE_BYTES + 1)]) {
    const draft = { ...doc, text }
    assert.equal(reuseChange(draft, value, 'append'), null)
    const change = reuseChange(draft, value, 'replace', true)
    assert.equal(change.after.text, value.text)
    assert.equal(undoReuse(change.after, change), draft)
  }
})

test('当前项目登记信息加载中或失败时，已有的会话入口仍可作来源，不能借用工作区身份', async () => {
  const { doc, listing, local, sessionId } = fixture()
  const reader = createReuseReader()
  for (const state of [{ pending: true }, { projectIssue: 'unavailable' }]) {
    const group = { workspaceId: 'C', title: 'Current', path: listing.cwd, files: [], ...state }
    const data = { ...listing, workspaces: [...listing.workspaces, group] }
    const rows = reuseGroups(data, sessionId).filter(row => row.current)
    assert.equal(rows.length, 1)
    assert.deepEqual(rows[0].files, [local])
    assert.equal(reuseGroups(data, null).some(row => row.current), false)
    const calls = []
    const call = (...args) => { calls.push(args); return readResult(local, 'ok') }
    assert.equal((await reader.read({ doc, listing: data, sessionId, call }, local.id)).file.text, 'ok')
    assert.deepEqual(calls, [['readFile', { sessionId, id: local.id }]])
  }
})

test('索引、分批探测和重试不打断已选会话来源；切换至登记入口必须重新读取', async () => {
  const { listing, global, local, sessionId } = fixture()
  const doc = fileDoc({ ...global, version: 'base', text: 'global' }, sessionId)
  const workspace = { workspaceId: 'C', title: '工作区', path: 'D:/work', files: [] }
  const registered = { ...local, id: 'registered-c', workspaceId: 'C' }
  const stages = [null, { pending: true }, { projectIssue: 'unavailable' }, { pending: true }, { files: [registered] }]
    .map(state => ({ ...listing, indexPending: !state, workspaces: state ? [{ ...workspace, ...state }] : [] }))
  const reader = createReuseReader(), calls = []
  const call = (...args) => { calls.push(args); return readResult(local, 'local', '1') }
  const groupKey = reuseGroups(stages[0], sessionId).find(g => g.current).key
  let preview
  for (const data of stages) {
    const current = reuseGroups(data, sessionId, groupKey).filter(g => g.current)
    assert.equal(current.length, 1)
    assert.equal(current[0].key, groupKey)
    assert.equal(current[0].sessionOnly, true)
    assert.equal(current[0].workspaceId, undefined)
    assert.deepEqual(current[0].files, [local])
    const result = await reader.read({ doc, listing: data, sessionId, groupKey, call }, local.id, preview)
    assert.equal(result.file?.text, 'local')
    preview = result.file
  }
  const loaded = stages.at(-1), context = { doc, listing: loaded, sessionId, groupKey, call }
  assert.deepEqual(reuseGroups(loaded, sessionId).find(g => g.current).files, [registered])
  assert.deepEqual(await reader.read({ ...context, groupKey: 'workspace:C' }, local.id, preview), { error: 'reuseLost' })
  assert.deepEqual(await reader.read(context, registered.id, preview), { error: 'reuseLost' })
  assert.deepEqual(await reader.read({ ...context, sessionId: null }, local.id, preview), { error: 'reuseLost' })
  for (const status of ['unavailable', 'missing']) {
    const data = { ...loaded, workspaces: [{ ...workspace, files: [{ ...registered, status }] }] }
    assert.deepEqual(await reader.read({ ...context, listing: data }, local.id, preview), { error: 'reuseLost' })
  }
  assert.deepEqual(calls, stages.map(() => ['readFile', { sessionId, id: local.id }]))
})

test('空来源、加载中、索引失败及项目部分不可用显示不同提示，已加载来源仍可使用', () => {
  const { global } = fixture()
  const status = data => {
    const listing = { files: [], workspaces: [], ...data }
    return reuseStatus(listing, reuseGroups(listing, 's'))
  }
  assert.equal(status({}), 'reuseEmpty')
  assert.equal(status({ indexPending: true }), 'loadingProjects')
  assert.equal(status({ files: [global], workspaces: [{ pending: true, files: [] }] }), 'loadingProjects')
  assert.equal(status({ registryError: true }), 'registryError')
  assert.equal(status({ files: [global], workspaces: [{ projectIssue: 'unavailable', files: [] }] }), 'reusePartial')
  assert.equal(status({ files: [{ ...global, status: 'unavailable' }] }), 'reusePartial')
  assert.equal(status({ files: [global] }), null)
})

test('追加含无效字符且替换也超限时，不提示用户执行不可用的操作', () => {
  const { doc, value } = fixture()
  doc.file.format = fileFormat('\uFEFFsaved')
  const plan = reusePlan({ ...doc, text: '\0' }, { ...value, text: 'x'.repeat(MAX_FILE_BYTES) })
  assert.equal(plan.appendIssue, 'INVALID_TEXT')
  assert.equal(plan.replaceBytes, MAX_FILE_BYTES + 3)
  assert.equal(plan.replace, null)
  for (const text of reuseLabels.reuseInvalidDraft) assert.doesNotMatch(text, /替换|replace/i)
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

test('复用对比保留纯空行增删的换行和行数，不把有正文的行标为空行', () => {
  for (const [before, after, kind, text, count] of [
    ['', '\n', 'add', '\n', 1], ['\n\n', '', 'del', '\n\n', 2],
    ['甲\n乙\n', '甲\n\n\n乙\n', 'add', '\n\n', 2], ['甲\n\n', '甲\n', 'del', '\n', 1],
    ['', '\r\n\r\n', 'add', '\r\n\r\n', 2], ['', '甲\n\n', 'add', '甲\n\n', 0],
  ]) {
    const { parts } = reuseDifference(before, after)
    const change = parts.find(part => part.kind === kind)
    assert.equal(change.text, text)
    assert.equal(change.blankLines, count)
    assert.equal(parts.filter(p => p.kind !== 'add').map(p => p.text).join(''), before)
    assert.equal(parts.filter(p => p.kind !== 'del').map(p => p.text).join(''), after)
  }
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
