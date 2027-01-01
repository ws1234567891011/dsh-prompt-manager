import test from 'node:test'
import assert from 'node:assert/strict'
import { fileFormat } from '../lib/format.js'
import { createDrafts, openEntry, readComparison } from '../ui/drafts.js'
import { findProjects } from '../ui/find.js'
import { planMerge, restoreMerge } from '../ui/merge.js'
import { fileDoc, payload, targetIssue } from '../ui/model.js'
import { applyGroups, beginGroups, invalidateProjects, projectIndex, updateFileStatus } from '../ui/project-state.js'
import { bindFileRead, updateSavedStatus } from '../ui/read-retry.js'
import { reviewStamp } from '../ui/review.js'
import { commitDraft } from '../ui/save.js'

function group(workspaceId) {
  const root = workspaceId === 'f' ? '/other' : '/repo'
  const file = { workspaceId, id: `file-${workspaceId}`, scope: 'project', name: 'AGENTS.md',
    directory: root, path: `${root}/AGENTS.md`, status: 'exists', size: 4 }
  return { workspaceId, path: `${root}/${workspaceId}`, projectRoot: root,
    scopeKey: `scope-${workspaceId}`, scopeGeneration: 1, files: [file] }
}
const snapshot = (file, text = 'base', version = '1') => ({ ...file, text, version, size: Buffer.byteLength(text), format: fileFormat(text) })
const offline = (listing, id) => invalidateProjects(listing, findProjects(listing), { unavailableWorkspaceIds: [id] })
const revoke = listing => invalidateProjects(listing, findProjects(listing), { changedWorkspaceIds: ['b'] })
function retryB(listing, b) {
  const request = { workspaceIds: ['b'], retry: true }
  return applyGroups(beginGroups(listing, request), [b], request)
}

for (const { scenario, change, hit, accepted } of [
  { scenario: 'B 失联', change: state => offline(state, 'b') },
  { scenario: 'B 撤销登记', change: revoke },
  { scenario: 'B 失联后恢复', change: (state, b) => retryB(offline(state, 'b'), b) },
  { scenario: '命中后目录返回 B 已迁移', hit: true, change: (state, b, probe) => applyGroups(state, [{ ...b, path: '/moved' }], probe) },
  { scenario: '仅 F 失联，允许切换', accepted: true, change: state => offline(state, 'f') },
  { scenario: '仅 F 失联，允许命中先于目录返回', accepted: true, hit: true, change: state => offline(state, 'f') },
]) {
  test(`共享草稿 A 暂停手工合并，打开 B 期间：${scenario}`, async () => {
    const [a, b, f] = ['a', 'b', 'f'].map(group)
    const shelf = createDrafts(), draft = { ...fileDoc(snapshot(a.files[0]), 's'), text: 'mine' }
    const latest = snapshot(a.files[0], 'external', '2')
    const merge = { plan: planMerge(draft, latest), choices: [{ text: 'manual' }] }
    shelf.track(draft); shelf.pause(draft, latest, merge)

    const probe = { workspaceIds: ['b'] }, { workspaceId, id, path, name } = b.files[0]
    const selector = hit ? { workspaceId, id, path, name, version: '2', line: 1, column: 1 } : b.files[0]
    let listing = { files: [], workspaces: [a, b, f] }
    if (hit) listing = beginGroups({ ...listing, workspaces: [a, { ...b, files: [] }, f] }, probe)
    const validate = bindFileRead(selector, listing), reply = Promise.withResolvers(), calls = []
    const pending = openEntry(shelf, selector, 's', (method, input) => {
      calls.push([method, input])
      return reply.promise
    }).then(({ value, next, issue }) => {
      validate(value, listing)
      assert.equal(issue, null)
      listing = updateFileStatus(listing, value)
      assert.ok(shelf.track(next))
    })
    assert.deepEqual(calls, [['readProjectFile', { workspaceId, id }]])
    listing = change(listing, b, probe)
    assert.ok(listing.workspaces[accepted ? 2 : 1].invalidated)
    reply.resolve(snapshot(b.files[0], 'external', '2'))
    if (accepted) {
      await pending
      if (hit) listing = applyGroups(listing, [b], probe)
    } else {
      await assert.rejects(pending, { code: 'workspaceChanged' })
      assert.equal(shelf.get(draft), draft)
    }
    const doc = shelf.get(draft), target = accepted ? 'b' : 'a'
    const identity = { workspaceId: target, id: `file-${target}` }
    assert.deepEqual(payload(doc), { ...identity, text: 'mine', version: '1' })
    assert.equal(reviewStamp({ doc, listing, sessionId: 's' }, shelf)?.merge, merge)
    const saved = shelf.paused(doc)
    const merged = restoreMerge(doc, saved.latest, saved.state).resolve(saved.state.choices)
    assert.deepEqual(payload(merged), { ...identity, text: 'manual', version: '2' })
  })
}

test('刷新可在索引或目录之前读回；确认移除、失联或重试恢复后仅接受新请求', async () => {
  const b = group('b'), file = snapshot(b.files[0]), probe = { workspaceIds: ['b'] }
  const fresh = { indexPending: true, files: [], workspaces: [] }
  const indexed = { files: [], indexPending: false, workspaces: projectIndex([b], 2) }
  const pending = beginGroups(indexed, probe), ready = applyGroups(pending, [b], probe)
  const lostPath = { ...indexed, workspaces: projectIndex([{ ...b, path: '' }], 2) }
  const lost = offline(ready, 'b'), restored = retryB(lost, b)
  const validate = bindFileRead(file, fresh)
  const value = await readComparison(fileDoc(file, 's'), 's', async () => file)
  for (const current of [fresh, indexed, pending, ready]) assert.doesNotThrow(() => validate(value, current))
  for (const current of [{ ...indexed, workspaces: [] }, { ...indexed, registryError: true }, lostPath, lost, restored]) {
    assert.throws(() => validate(value, current), { code: 'workspaceChanged' })
  }
  assert.doesNotThrow(() => bindFileRead(file, restored)(value, restored))
})

test('单文件重读允许恢复和大小同步，不能跨过项目重试、登记变更或入口替换', async () => {
  const b = group('b'), file = b.files[0], listing = { workspaces: [b], files: [] }
  const { size, ...identity } = file
  const unavailable = { ...identity, status: 'unavailable', reason: 'IO_ERROR' }
  const before = { ...listing, workspaces: [{ ...b, files: [unavailable] }] }
  const retry = bindFileRead(unavailable, before)
  const { value } = await openEntry(createDrafts(), unavailable, 's', async () => snapshot(file, 'ok', '2'))
  assert.doesNotThrow(() => retry(value, before))
  const validate = bindFileRead(file, listing)
  assert.doesNotThrow(() => validate(value, updateFileStatus(listing, value)))
  assert.throws(() => validate(value, retryB(listing, b)), { code: 'workspaceChanged' })
  for (const patch of [{ scopeGeneration: 2 }, { scopeKey: 'elsewhere' }, { files: [] },
    { files: [{ ...file, name: 'other' }] }, { files: [{ ...file, directory: '/new' }] }]) {
    assert.throws(() => validate(value, { ...listing, workspaces: [{ ...b, ...patch }] }), { code: 'workspaceChanged' })
  }
})

test('登记别名被移除不影响全局或会话入口', async () => {
  const b = group('b')
  for (const scope of ['global', 'project']) {
    const local = { ...b.files[0], workspaceId: undefined, scope }
    const listing = { files: [local], workspaces: [b] }, validate = bindFileRead(local, listing)
    const { value } = await openEntry(createDrafts(), local, 's', async (method, input) => {
      assert.equal(method, 'readFile')
      assert.deepEqual(input, { sessionId: 's', id: local.id })
      return snapshot(local)
    })
    assert.doesNotThrow(() => validate(value, revoke(listing)))
  }
})

for (const verify of [false, true]) {
  test(`保存${verify ? '中断后只读确认' : '直接成功'}：有效回执优先于旧探测，不覆盖后发的撤销、恢复或重试`, async () => {
    const [a, b, f] = ['a', 'b', 'f'].map(group), base = snapshot(b.files[0])
    const shelf = createDrafts(), doc = { ...fileDoc(base, 's'), text: 'saved' }
    shelf.track(doc)
    const old = { workspaceIds: ['a'] }, local = { ...a.files[0], workspaceId: undefined, id: 'local' }
    const initial = { files: [local], workspaces: [a, b, f] }
    // Saving after a completed retry is valid. Only a *new* retry can supersede it.
    const ready = retryB(offline(initial, 'b'), b)
    const listing = updateFileStatus(beginGroups(ready, old), base)
    const stamp = reviewStamp({ doc, listing, sessionId: 's' }, shelf)
    assert.ok(stamp?.retry && stamp.invalidated)
    const reply = Promise.withResolvers(), calls = []
    const pending = commitDraft(doc, 's', (method, input) => {
      calls.push([method, input])
      if (verify && method === 'saveProjectFile') throw { code: 'IO_ERROR' }
      return reply.promise
    })
    assert.equal(calls[0][0], 'saveProjectFile')

    // Branch the immutable listing while the same receipt is still outstanding.
    const other = offline(listing, 'f'), lost = offline(listing, 'b'), restored = retryB(lost, b)
    const retry = { workspaceIds: ['b'], retry: true }, waiting = beginGroups(listing, retry)
    const retried = applyGroups(waiting, [b], retry), removed = revoke(listing)
    const { size, ...identity } = b.files[0]
    const refusal = { ...b, files: [{ ...identity, status: 'unavailable', reason: 'IO_ERROR' }] }
    const denied = applyGroups(waiting, [refusal], retry)
    assert.equal(targetIssue(doc, restored, 's'), null)
    assert.equal(retried.workspaces[1].files[0], stamp.entry)
    assert.notEqual(retried.workspaces[1].retryOrder, stamp.retry)

    const saved = snapshot(b.files[0], doc.text, '2')
    reply.resolve(saved)
    const receipt = await pending
    assert.deepEqual(receipt, { verified: verify, value: saved })
    const expected = [['saveProjectFile', { ...payload(doc), policySessionId: 's' }]]
    if (verify) expected.push(['readProjectFile', { workspaceId: 'b', id: 'file-b' }])
    assert.deepEqual(calls, expected)
    assert.ok(shelf.forget(doc))

    const valid = updateSavedStatus(other, receipt.value, stamp)
    assert.equal(valid.recent.get(base.path).size, saved.size)
    const finished = applyGroups(valid, [a], old)
    assert.equal(finished.recent, undefined)
    assert.deepEqual(finished.files[0], { ...local, size: saved.size })
    assert.deepEqual(finished.workspaces[0].files[0], { ...a.files[0], size: saved.size })
    assert.deepEqual(finished.workspaces[1].files[0], { ...b.files[0], size: saved.size })

    for (const current of [removed, lost, restored, waiting, retried, denied]) {
      const before = structuredClone(current)
      assert.equal(updateSavedStatus(current, receipt.value, stamp), current)
      assert.deepEqual(current, before)
      assert.equal(current.recent.get(base.path).size, base.size)
    }
    assert.deepEqual(applyGroups(waiting, [refusal], retry).workspaces[1].files, refusal.files)
  })
}
