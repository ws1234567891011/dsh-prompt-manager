import test from 'node:test'
import assert from 'node:assert/strict'
import { createManager } from '../lib/manager.js'
import { commitDraft, singleFlight } from '../ui/save.js'
import { ruleProblem } from '../lib/shared.js'
import { fileFormat } from '../lib/format.js'
import { changed, destructive, fileDoc, payload, reviewed, rulesDoc } from '../ui/model.js'
import { dictionary } from '../ui/i18n.js'
import { createDrafts } from '../ui/drafts.js'

const a = { id: 'a', name: 'x'.repeat(80), enabled: true, text: ' A ' }
const original = { revision: 12, rules: [a] }
const spaced = { ...original, rules: [{ ...a, name: `  ${a.name}  ` }] }

test('01/02/05 预览与保存使用同一名称规范；忽略无变化，仍校验版本', async () => {
  let writes = 0
  const manager = createManager({ global: { get: () => original, set: () => ++writes } }, {})
  assert.equal(ruleProblem(spaced.rules), null)
  assert.equal(ruleProblem([{ ...a, name: a.name + 'y' }]), 'RULE_NAME')
  assert.equal(changed({ ...rulesDoc(original), ...spaced }), false)
  const preview = manager.query.previewRules(spaced)
  assert.equal(preview.change, 'unchanged')
  assert.deepEqual(reviewed(rulesDoc(spaced), preview).rules, original.rules)
  assert.deepEqual(await manager.owner.saveRules(spaced), original)
  await assert.rejects(manager.owner.saveRules({ ...spaced, revision: 10 }), { code: 'STALE_RULES' })
  assert.equal(writes, 0)
  assert.equal(manager.query.previewRules({ ...original, rules: [{ ...a, name: 'b' }] }).change, 'update')
})

test('03/04 清空与首次创建不同；撤回所有生效规则时要求确认', () => {
  const blank = { ...fileDoc({ version: null, text: '' }, 's'), editing: true }
  assert.ok(changed(blank) && !destructive(blank))
  assert.ok(destructive({ ...blank, file: { version: 'v1', text: 'old' }, text: ' ' }))
  assert.ok(destructive({ ...rulesDoc(original), rules: [{ ...a, enabled: false }] }))
  assert.equal(destructive(rulesDoc(original)), false)
})

test('07 并发保存只进入一次；失败后可再次手工检查', async () => {
  const run = singleFlight()
  let writes = 0
  await Promise.all([run(async () => ++writes), run(async () => ++writes)])
  assert.equal(writes, 1)
  await assert.rejects(run(async () => { throw Error('offline') }))
  assert.equal(await run(async () => ++writes), 2)
})

test('跨面板并发提交提示忙碌，不消耗另一份检查结果，也不排队自动保存', async () => {
  const save = singleFlight(), gate = Promise.withResolvers(), events = []
  const first = save(() => { events.push('first'); return gate.promise })
  const second = () => save(() => events.push('second'), () => events.push('SAVE_BUSY'))
  await second()
  assert.deepEqual(events, ['first', 'SAVE_BUSY'])
  gate.resolve(); await first
  assert.deepEqual(events, ['first', 'SAVE_BUSY'])
  await second()
  assert.deepEqual(events, ['first', 'SAVE_BUSY', 'second'])
  for (const locale of ['zh', 'en']) {
    const t = dictionary[locale]
    assert.ok(t.SAVE_BUSY && t.sessionChanged.includes(t.projects) && t.sessionBound.includes(t.projects))
    assert.doesNotMatch(t.verifiedSave, /中断|interrupt/i)
  }
})

const project = { id: 'f', scope: 'project', workspaceId: 'p', path: '/p/AGENTS.md', name: 'AGENTS.md', directory: '/p', version: null,
  text: '', status: 'missing', format: fileFormat('') }
const draft = { ...fileDoc(project, 's'), editing: true, text: 'draft' }
const saved = { ...project, version: '2', status: 'exists', size: 5, text: 'draft', format: fileFormat('draft') }

test('08 响应丢失只复读不重试，目标和内容不一致不误报成功', async () => {
  const calls = []
  const reread = value => commitDraft(draft, 'new', async (name, input) => {
    calls.push([name, input])
    if (name === 'saveProjectFile' || !value) throw Error('offline')
    return value
  })
  assert.ok((await reread(saved)).verified)
  assert.deepEqual(calls, [['saveProjectFile', { id: 'f', workspaceId: 'p', version: null, text: 'draft', policySessionId: 'new' }],
    ['readProjectFile', { id: 'f', workspaceId: 'p' }]])
  await assert.rejects(reread({ ...saved, text: 'other', version: '3' }), { code: 'STALE_VERSION' })
  await assert.rejects(reread(null), { code: 'UNKNOWN_SAVE' })
  const rules = rulesDoc(original)
  const result = await commitDraft(rules, 's', async name => {
    if (name === 'saveRules') throw { code: 'STORAGE_FAILED' }
    return { ...original, revision: 13 }
  })
  assert.ok(result.verified)
})

test('会话切换只影响写入策略，不改变登记目标；全局文件预览、保存、复读不借用旧会话', async () => {
  const { workspaceId, ...local } = project
  const global = { ...draft, file: { ...local, scope: 'global' } }
  const calls = []
  const call = async (name, input) => {
    calls.push([name, input])
    if (name === 'saveFile') throw Error('offline')
    return name === 'readFile' ? { ...saved, scope: 'global', workspaceId: undefined } : saved
  }
  for (const id of ['new', null]) {
    const preview = payload(draft, id)
    assert.deepEqual(preview, { workspaceId, id: 'f', text: 'draft', version: null })
    assert.equal((await commitDraft(draft, id, call)).verified, false)
    assert.deepEqual(calls.shift(), ['saveProjectFile', id === null ? preview : { ...preview, policySessionId: id }])
    assert.deepEqual(payload(global, id), { sessionId: id, id: 'f', text: 'draft', version: null })
    assert.equal((await commitDraft(global, id, call)).verified, true)
    assert.deepEqual(calls.splice(0), [['saveFile', payload(global, id)], ['readFile', { sessionId: id, id: 'f' }]])
  }
  await assert.rejects(commitDraft({ ...draft, file: local }, 'new', call), { code: 'sessionChanged' })
  for (const doc of [global, draft, rulesDoc(original)]) {
    await assert.rejects(commitDraft(doc, undefined, call), { code: 'SESSION_UNAVAILABLE' })
  }
  assert.deepEqual(calls, [])
})

test('明确的权限拒绝不二次调用，不重试、不覆盖其他草稿；两种语言分别说明原因', async () => {
  const shelf = createDrafts(), other = { ...rulesDoc(original), rules: [] }
  shelf.track(draft); shelf.track(other)
  const reasons = ['ACCESS_DENIED', 'READ_ONLY', 'OUTSIDE_WORKSPACE', 'SESSION_UNAVAILABLE', 'POLICY_UNAVAILABLE', 'FILE_ACCESS_DENIED']
  for (const code of reasons) {
    let calls = 0
    await assert.rejects(commitDraft(draft, 'new', async () => { calls++; throw { code } }), { code })
    assert.equal(calls, 1)
    assert.equal(shelf.get(draft), draft); assert.equal(shelf.last(), other)
  }
  for (const locale of ['en', 'zh']) {
    const labels = reasons.map(code => dictionary[locale][code])
    assert.ok(labels.every(Boolean)); assert.equal(new Set(labels).size, reasons.length)
  }
})

test('不完整或错目标的成功帧必须重读；同文不同字节、路径或工作区不能当作成功', async () => {
  for (const patch of [{ id: 'another' }, { path: '/elsewhere' }, { workspaceId: 'x' }, { scope: 'global' },
    { name: 'other' }, { directory: undefined }, { workspaceTitle: {} }, { version: 'v\0' }, { version: 'x'.repeat(4097) },
    { version: undefined }, { version: '' }, { version: null }, { format: undefined }, { status: 'missing' },
    { format: fileFormat('\uFEFFdraft') }, { size: saved.size + 1 }]) {
    const bad = { ...saved, ...patch }, names = []
    await assert.rejects(commitDraft(draft, 's', async name => { names.push(name); return bad }),
      err => ['STALE_VERSION', 'UNKNOWN_SAVE'].includes(err.code))
    assert.deepEqual(names, ['saveProjectFile', 'readProjectFile'])
    assert.deepEqual(await commitDraft(draft, 's', async name => name === 'saveProjectFile' ? bad : saved), { verified: true, value: saved })
  }
  const raw = '\uFEFF中\r\n文\n', text = '中\n文\n'
  const doc = { ...draft, file: { ...project, format: fileFormat(raw) }, text }
  const value = { ...saved, format: fileFormat(raw), text, size: Buffer.byteLength(raw) }
  assert.deepEqual(await commitDraft(doc, 's', async () => value), { verified: false, value })
  await assert.rejects(commitDraft(doc, 's', async () => ({ ...value, format: fileFormat('\uFEFF中\n文\r\n') })), { code: 'STALE_VERSION' })
})

test('规则回执核对版本和全组内容，保留存储拒绝和并发冲突的不同提示', async () => {
  const rules = { ...rulesDoc(original), rules: [] }
  for (const [fresh, code] of [[original, 'STORAGE_FAILED'], [{ ...original, revision: 13 }, 'STALE_RULES'],
    [{ revision: 13 }, 'UNKNOWN_SAVE'], [null, 'UNKNOWN_SAVE']]) {
    const calls = []
    await assert.rejects(commitDraft(rules, null, async (name, input) => {
      calls.push([name, input]); if (name === 'saveRules') throw { code: 'STORAGE_FAILED' }; return fresh
    }), { code })
    assert.deepEqual(calls, [['saveRules', { revision: 12, rules: [] }], ['list', { sessionId: null }]])
  }
  const value = { revision: 13, rules: [] }
  assert.deepEqual(await commitDraft(rules, 's', async name => name === 'list' ? { ...value, suggestion: {}, files: [] } : original), { verified: true, value })
})

test('规则成功帧和断连读回都必须为相邻版本且精确匹配，不能把其他会话信息带回面板', async () => {
  const disabled = { id: 'off', name: 'Hidden', enabled: false, text: 'not injected' }
  const doc = { ...rulesDoc(original), rules: [a, disabled] }
  const saved = { revision: 13, rules: doc.rules }
  const reply = { ...saved, files: ['unrelated'], suggestion: { token: 'other' } }
  assert.deepEqual(await commitDraft(doc, 's', async () => reply), { verified: false, value: saved })
  for (const [bad, code] of [[{ ...saved, revision: 14 }, 'STALE_RULES'], [{ ...saved, revision: 12 }, 'UNKNOWN_SAVE'],
    [{ ...saved, rules: [disabled, a] }, 'STALE_RULES'], [{ ...saved, rules: [a, { ...disabled, text: 'other' }] }, 'STALE_RULES'],
    ...[null, a, { ...disabled, name: ' Hidden ' }, { ...disabled, enabled: 0 }, { ...disabled, extra: true }]
      .map(row => [{ ...saved, rules: [a, row] }, 'UNKNOWN_SAVE'])]) {
    const calls = []
    await assert.rejects(commitDraft(doc, 's', async name => { calls.push(name); return bad }), { code })
    assert.deepEqual(calls, ['saveRules', 'list'])
    assert.deepEqual(await commitDraft(doc, 's', async name => name === 'list' ? reply : bad), { verified: true, value: saved })
  }
})

test('断连后仅重读一次：三种文件入口、BOM、换行与规则回执的 148 种情况', async () => {
  const totals = {}
  async function verify(doc, fresh, expected, names) {
    const calls = []
    const attempt = commitDraft(doc, 's', async name => {
      calls.push(name)
      if (calls.length === 1) throw Error('connection lost')
      return fresh
    })
    if (expected === 'verified') assert.deepEqual(await attempt, { verified: true, value: fresh })
    else await assert.rejects(attempt, { code: expected })
    assert.deepEqual(calls, names)
    totals[expected] = (totals[expected] ?? 0) + 1
  }
  const text = '新内容🌳\n第二行\n'
  for (const target of [{ scope: 'global' }, { scope: 'project' }, { scope: 'project', workspaceId: 'w' }]) {
    const names = target.workspaceId ? ['saveProjectFile', 'readProjectFile'] : ['saveFile', 'readFile']
    for (const bom of ['', '\uFEFF']) for (const eol of ['\n', '\r', '\r\n']) {
      const raw = bom + text.replaceAll('\n', eol)
      const file = { ...target, path: '/p/AGENTS.md', name: 'AGENTS.md', directory: '/p', id: 'original', status: 'exists', version: 'v1',
        text: 'base\n', format: fileFormat(bom + 'base' + eol) }
      const doc = { ...fileDoc(file, 's'), text }
      const good = { ...file, text, size: Buffer.byteLength(raw), format: fileFormat(raw), version: 'v2' }
      await verify(doc, good, 'verified', names)
      for (const patch of [{ text: '外部修改' }, { format: { ...good.format, bom: !bom } },
        { format: fileFormat(bom + text.replaceAll('\n', eol === '\n' ? '\r\n' : '\n')) }, { size: good.size + 1 }]) {
        await verify(doc, { ...good, ...patch }, 'STALE_VERSION', names)
      }
      for (const patch of [{ id: 'other' }, { version: 'v1' }, { workspaceId: 'other' }]) {
        await verify(doc, { ...good, ...patch }, 'UNKNOWN_SAVE', names)
      }
    }
  }
  const doc = { ...rulesDoc(original), rules: [] }, names = ['saveRules', 'list']
  await verify(doc, { revision: 13, rules: [] }, 'verified', names)
  await verify(doc, original, 'UNKNOWN_SAVE', names)
  for (const revision of [13, 14]) await verify(doc, { ...original, revision }, 'STALE_RULES', names)
  assert.deepEqual(totals, { verified: 19, STALE_VERSION: 72, UNKNOWN_SAVE: 55, STALE_RULES: 2 })
})
