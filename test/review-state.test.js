import test from 'node:test'
import assert from 'node:assert/strict'
import { createManager } from '../lib/manager.js'
import { fileFormat, storedText } from '../lib/format.js'
import { createDrafts, reloadComparison } from '../ui/drafts.js'
import { fileDoc, payload, rulesDoc, targetIssue, updateFileStatus } from '../ui/model.js'
import { acceptPreview, checkedAction, currentReview, entryConflict, reviewStamp } from '../ui/review.js'
import { applyGroups, beginGroups, invalidateProjects } from '../ui/project-state.js'
import { findProjects } from '../ui/find.js'

function editing(doc, listing) {
  const shelf = createDrafts()
  assert.ok(shelf.track(doc))
  const view = { doc, listing, sessionId: 's', mode: 'edit', latest: null }
  const stamp = reviewStamp(view, shelf)
  assert.ok(stamp)
  function check(preview, live = view) {
    const next = acceptPreview(stamp, live, shelf, preview)
    return { ...live, ...next, mode: 'diff' }
  }
  return { shelf, view, stamp, check }
}

function fileCase(text = '草稿🌲\n第二行\n', missing = false) {
  const original = missing ? '' : '\uFEFF原文\r\n下一行\n'
  const entry = { scope: 'project', workspaceId: 'p', id: 'f', name: 'AGENTS.md', directory: '/repo',
    path: '/repo/AGENTS.md', ...(missing ? { status: 'missing' } : { status: 'exists', size: Buffer.byteLength(original) }) }
  const group = { workspaceId: 'p', title: 'P', path: '/repo', projectRoot: '/repo', scopeKey: 'key', files: [entry] }
  const file = { ...entry, version: missing ? null : '1', text: missing ? '' : '原文\n下一行\n', format: fileFormat(original) }
  const doc = { ...fileDoc(file, 's'), text, editing: true }
  const after = text.replace(/\r\n?/g, '\n'), stored = storedText(file.format, after)
  const preview = { before: file.text, after, change: missing ? 'create' : after === file.text ? 'unchanged' : 'update',
    size: Buffer.byteLength(stored), format: fileFormat(stored) }
  return { group, preview, ...editing(doc, { workspaces: [group], files: [] }) }
}

test('错误预览不能把文件草稿还原成原文、清空、改写格式或授权保存', () => {
  const { view, preview, check, shelf } = fileCase('草稿🌲\r\n第二行\r')
  const original = structuredClone(view.doc)
  for (const bad of [null, undefined, {}, ...[
    { before: '' }, { after: preview.before, change: 'unchanged' }, { after: '' }, { after: '其他内容' },
    { after: view.doc.text }, { change: 'create' }, { size: preview.size - 1 }, { size: String(preview.size) },
    { format: null }, ...[{ bom: false }, { finalNewline: false }, { eol: 'LF' }, { mixed: undefined }]
      .map(patch => ({ format: { ...preview.format, ...patch } })),
  ].map(patch => ({ ...preview, ...patch }))]) {
    assert.throws(() => check(bad), { code: 'PREVIEW_MISMATCH' })
    assert.equal(shelf.last(), view.doc)
    assert.deepEqual(view.doc, original)
  }
  const ready = check(preview)
  assert.equal(ready.doc.text, '草稿🌲\n第二行\n')
  assert.equal(shelf.last(), ready.doc)
  assert.equal(checkedAction(ready.checked, ready, shelf), 'save')
  assert.throws(() => check(preview), { code: 'reviewExpired' })
})

test('预览逐条检查关闭的规则、顺序、名称和正文，成功只采用本地规范化结果', () => {
  const listing = { revision: 9, rules: [
    { id: 'a', name: 'A', enabled: true, text: '启用' }, { id: 'b', name: 'B', enabled: false, text: '隐藏' },
  ] }
  const doc = { ...rulesDoc(listing), rules: [listing.rules[0], { ...listing.rules[1], name: ' B2 ', text: '已改' }] }
  const { check, shelf } = editing(doc, listing)
  const manager = createManager({ global: { get: () => listing } }, {})
  const preview = manager.query.previewRules(payload(doc))
  assert.equal(preview.before, preview.after)
  const [a, b] = preview.rules
  for (const patch of [{ rules: null }, { rules: [a] }, { rules: [a, null] }, { rules: [b, a] }, { rules: listing.rules },
    { change: 'unchanged' }, { before: '' }, { after: '' }, ...[
      { id: 'c' }, { enabled: true }, { text: '隐藏' }, { name: ' B2 ' },
    ].map(change => ({ rules: [a, { ...b, ...change }] }))]) {
    assert.throws(() => check({ ...preview, ...patch }), { code: 'PREVIEW_MISMATCH' })
    assert.equal(shelf.last(), doc)
  }
  const ready = check(preview)
  assert.equal(checkedAction(ready.checked, ready, shelf), 'apply')
  assert.equal(ready.doc.rules[1].name, 'B2')
  assert.notEqual(ready.doc.rules[1], b)
  assert.equal(checkedAction(ready.checked, { ...ready, listing: { ...listing, revision: 10 } }, shelf), null)
})

test('重新检查、关闭对比、切换会话或改稿后，旧清空确认入口不再可用', () => {
  const { check, preview, shelf } = fileCase('')
  const ready = check(preview), token = ready.checked
  assert.equal(checkedAction(token, ready, shelf), 'save')
  for (const patch of [{ checked: null }, { busy: 'working' }, { mode: 'edit' }, { conflict: true },
    { latest: {} }, { sessionId: 'other' }, { sessionId: undefined }, { doc: { ...ready.doc } }]) {
    assert.equal(checkedAction(token, { ...ready, ...patch }, shelf), null)
  }
  assert.equal(checkedAction(token, null, shelf), null)
  const next = { ...ready.doc, text: '新修改' }
  shelf.track(next)
  assert.equal(checkedAction(token, ready, shelf), null)
  assert.equal(shelf.last(), next)
})

test('项目失联使在途预览、旧确认失效；重试成功也不恢复，其他项目加载不影响本次确认', () => {
  for (const confirmed of [true, false]) {
    const { group, view, check, preview, shelf, stamp } = fileCase()
    const initial = confirmed ? check(preview) : view
    const token = confirmed ? initial.checked : stamp
    const extra = { ...initial.listing, workspaces: [group, { workspaceId: 'other', files: [] }] }
    const other = { workspaceIds: ['other'] }
    const listing = applyGroups(beginGroups(extra, other), [], other)
    assert.ok(currentReview(token, { ...initial, listing }, shelf))
    const offline = invalidateProjects(listing, findProjects(listing), { unavailableWorkspaceIds: ['p'] })
    const retry = { workspaceIds: ['p'], retry: true }
    const pending = beginGroups(offline, retry)
    const restored = applyGroups(pending, [group], retry)
    assert.equal(targetIssue(initial.doc, restored, 's'), null)
    for (const state of [offline, pending, restored]) {
      const live = { ...initial, listing: state }
      assert.equal(currentReview(token, live, shelf), false)
      if (confirmed) assert.equal(checkedAction(token, live, shelf), null)
      else assert.throws(() => check(preview, live), { code: 'reviewExpired' })
      assert.equal(shelf.get(initial.doc), initial.doc)
    }
  }
})

test('外部新建或删除时仍能读取对比；空文件创建和清空原文件是不同操作', () => {
  for (const missing of [false, true]) {
    const { check, preview, shelf } = fileCase('', missing)
    const ready = check(preview)
    assert.equal(checkedAction(ready.checked, ready, shelf), missing ? 'createFile' : 'save')
    const listing = updateFileStatus(ready.listing, { path: ready.doc.file.path, status: missing ? 'exists' : 'missing', size: 0 })
    const next = { ...ready, listing }
    assert.ok(entryConflict(next.doc, listing))
    assert.ok(reviewStamp(next, shelf))
    assert.equal(checkedAction(ready.checked, next, shelf), null)
    assert.equal(shelf.last(), ready.doc)
  }
})

test('采用版本的重读期间若手动合并变化，旧确认不能清除已暂存的选择', async () => {
  const { view, shelf, check, preview } = fileCase()
  const { doc } = view, text = '其他人保存'
  const latest = { ...doc.file, version: '2', text, size: Buffer.byteLength(text), format: fileFormat(text) }
  const live = { ...view, latest }
  shelf.pause(doc, latest, { choices: ['latest'] })
  const stamp = reviewStamp(live, shelf)
  assert.ok(currentReview(stamp, live, shelf))
  const response = Promise.withResolvers()
  const pending = reloadComparison(doc, latest, 's', () => response.promise, true)
  shelf.pause(doc, latest, { choices: [{ text: '新的手工编辑' }] })
  response.resolve(latest)
  assert.equal((await pending).fresh, latest)
  assert.equal(currentReview(stamp, live, shelf), false)
  assert.throws(() => check(preview), { code: 'reviewExpired' })
  assert.equal(shelf.paused(doc).state.choices[0].text, '新的手工编辑')
})

test('同批收到目录撤销和采用版本回执时，按已收到的目录拒绝清除合并稿', async () => {
  const { view, shelf } = fileCase(), { doc, listing } = view
  const text = 'other', latest = { ...doc.file, version: '2', text, size: text.length, format: fileFormat(text) }
  const painted = { ...view, latest }, state = { choices: [{ text: 'manual change' }] }
  shelf.pause(doc, latest, state)
  const stamp = reviewStamp(painted, shelf)
  const read = Promise.withResolvers(), pending = reloadComparison(doc, latest, 's', () => read.promise, true)
  const received = invalidateProjects(listing, findProjects(listing), { changedWorkspaceIds: ['p'] })
  read.resolve(latest)
  assert.equal((await pending).fresh, latest)
  assert.equal(currentReview(stamp, painted, shelf), true)
  assert.equal(currentReview(stamp, { ...painted, listing: received }, shelf), false)
  assert.equal(shelf.paused(doc).state, state)
})

test('远程会话可对比登记和全局文件，但不出示写入操作；本地默认策略仍可检查', () => {
  for (const global of [true, false]) for (const remote of [true, false]) {
    const { view, preview } = fileCase()
    const file = global ? { ...view.doc.file, scope: 'global', workspaceId: undefined } : view.doc.file
    const { shelf, view: live } = editing({ ...view.doc, file }, { ...view.listing, files: global ? [file] : [],
      projectIssue: remote ? 'remote' : 'no-session' })
    live.sessionId = remote ? 'remote' : null
    const result = acceptPreview(reviewStamp(live, shelf), live, shelf, preview)
    assert.equal(checkedAction(result.checked, { ...live, ...result, mode: 'diff' }, shelf), remote ? null : 'save')
    assert.equal(shelf.last(), result.doc)
  }
})
