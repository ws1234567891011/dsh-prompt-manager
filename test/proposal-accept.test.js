import assert from 'node:assert/strict'
import test from 'node:test'
import { fileFormat } from '../lib/format.js'
import { createManager, rpcHandler } from '../lib/manager.js'
import { createDrafts, MAX_DRAFTS } from '../ui/drafts.js'
import { planMerge, restoreMerge } from '../ui/merge.js'
import { fileDoc, rulesDoc, targetIssue, updateFileStatus } from '../ui/model.js'
import { onlyReuseUndo, reviewProposal } from '../ui/proposals.js'
import { reuseChange, undoReuse } from '../ui/reuse.js'
import { checkedListing } from '../ui/snapshots.js'

const sessionId = 'local'
const entry = { id: 'a'.repeat(64), scope: 'project', name: 'AGENTS.md', directory: '/repo',
  path: '/repo/AGENTS.md', status: 'exists', size: 4 }
const globalRow = { ...entry, id: 'b'.repeat(64), scope: 'global', directory: '/global', path: '/global/AGENTS.md' }
const alias = { ...entry, id: 'c'.repeat(64), workspaceId: 'w' }
const snapshot = (row, text = 'live', version = 'v2') => ({ ...row, text, version, format: fileFormat(text), size: Buffer.byteLength(text) })
const rules = text => [{ id: 'r', name: 'rule', text, enabled: true }]

async function setup(target = entry, text = 'suggested') {
  const shelf = createDrafts(), calls = []
  const local = { cwd: '/repo', projectRoot: '/repo', projectIssue: null, files: [globalRow, entry] }
  const files = {
    list: async () => local, read: async () => snapshot(target),
    preview: async (_session, _id, _version, after) => ({ before: 'live', after }),
  }
  const manager = createManager({ global: { get: () => ({ revision: 3, rules: rules('live') }) } }, files)
  const info = target ? await manager.propose(sessionId, 'file', { id: target.id, version: 'v2', text })
    : await manager.propose(sessionId, 'rules', { revision: 3, rules: rules(text) })
  const panel = { ...checkedListing(structuredClone(await manager.query.list({ sessionId }))),
    workspaces: [{ workspaceId: 'w', path: '/repo', projectRoot: '/repo', files: [alias] }] }
  const rpc = rpcHandler(manager)
  const review = () => reviewProposal(shelf, sessionId, info, async (name, input) => {
    calls.push(name)
    assert.ok(['list', 'suggestion', 'confirmSuggestion'].includes(name))
    assert.deepEqual(input, name === 'list' ? { sessionId } : { sessionId, token: info.token })
    const reply = await rpc(name, input, undefined, { principal: { kind: 'owner' } })
    if (!reply.ok) throw reply.error
    return structuredClone(reply.value)
  })
  return { shelf, calls, local, files, info, panel, review }
}

function pause(shelf, row = alias) {
  const mine = { ...fileDoc(snapshot(row, 'base', 'v1'), sessionId), text: 'mine' }
  const latest = snapshot(row), manual = { text: 'manual' }
  assert.ok(shelf.track(mine))
  const state = { plan: planMerge(mine, latest), choices: [manual], edits: [manual] }
  shelf.pause(mine, latest, state)
  return () => {
    assert.equal(shelf.get(mine), mine)
    const saved = shelf.paused(mine, latest)
    assert.equal(saved?.state, state)
    assert.equal(restoreMerge(mine, saved.latest, saved.state).resolve(saved.state.choices).text, 'manual')
  }
}

function restore(shelf, action = 'replace') {
  const mine = { ...fileDoc(snapshot(entry), sessionId), text: action === 'append' ? '' : 'mine' }
  assert.ok(shelf.track(mine))
  const change = reuseChange(mine, snapshot(globalRow), action, true)
  assert.ok(shelf.track(change.after))
  assert.equal(shelf.get(mine), undefined)
  assert.equal(undoReuse(change.after, change), mine)
  return change
}

for (const [name, target] of [['同一文件', entry], ['其他文件', globalRow], ['规则', null]]) {
  test(`${name}：可预览，但唯一撤销点阻止确认重读；撤销后重新查看才可接受`, async () => {
    const { shelf, calls, panel, review } = await setup(target)
    const pending = review()
    const change = restore(shelf), { after, before } = change
    const { recheck } = await pending
    await assert.rejects(recheck(onlyReuseUndo(after, change)), { code: 'proposalReuseUndo' })
    assert.deepEqual(calls, ['list', 'suggestion'])
    assert.ok(shelf.track(undoReuse(after, change)))
    const retry = await review()
    assert.equal(retry.previous, target === entry ? before : undefined)
    const take = await retry.recheck(false)
    const next = take(panel, false)
    assert.ok(shelf.track(next))
    assert.equal(shelf.get(before), target === entry ? next : before)
  })
}

test('确认重读期间追加恰好恢复原文：接收时保护撤销点，也不清除另一文件的手动合并', async () => {
  const { shelf, panel, review, files } = await setup(globalRow)
  const retained = pause(shelf, globalRow)
  const { recheck } = await review()
  const entered = Promise.withResolvers(), release = Promise.withResolvers()
  files.read = () => { entered.resolve(); return release.promise }
  const pending = recheck(false)
  await entered.promise
  const change = restore(shelf, 'append')
  release.resolve(snapshot(globalRow))
  const take = await pending
  assert.throws(() => take(panel, onlyReuseUndo(change.after, change)), { code: 'proposalReuseUndo' })
  retained()
  assert.equal(undoReuse(change.after, change), change.before)
  assert.equal(onlyReuseUndo({ ...change.after }, change), false)
  assert.equal(onlyReuseUndo(change.after, null), false)
  const dirty = reuseChange(change.after, snapshot(globalRow, 'more', 'v3'), 'append')
  assert.equal(onlyReuseUndo(dirty.after, dirty), false)
})

test('草稿或手动合并在确认前已变化：不再发送重读请求', async () => {
  for (const action of ['edit', 'merge', 'add', 'discard']) {
    const { shelf, calls, review } = await setup()
    if (action !== 'add') pause(shelf)
    const { previous, recheck } = await review()
    if (action === 'edit') shelf.track({ ...previous, text: 'newer' })
    if (action === 'merge') shelf.pause(previous, snapshot(alias), { choices: ['latest'] })
    if (action === 'add') pause(shelf)
    if (action === 'discard') shelf.forget(previous)
    await assert.rejects(recheck(false), { code: 'proposalDraftChanged' })
    assert.deepEqual(calls, ['list', 'suggestion'])
    if (action === 'merge') assert.deepEqual(shelf.paused(previous).state.choices, ['latest'])
  }
})

test('满额时拒绝新增，不挤掉其他草稿；仍可替换同路径登记入口下的原草稿', async () => {
  for (const target of [null, entry, globalRow]) {
    const { shelf, panel, review } = await setup(target)
    const retained = pause(shelf)
    const { previous, recheck } = await review()
    const take = await recheck(false)
    for (let i = 1; i < MAX_DRAFTS; i++) {
      const row = { ...entry, directory: `/p${i}`, path: `/p${i}/AGENTS.md` }
      assert.ok(shelf.track({ ...fileDoc(snapshot(row), sessionId), text: 'other' }))
    }
    const before = [...shelf.entries]
    retained()
    if (target === entry) {
      const next = take(panel, false)
      assert.equal(shelf.paused(previous), null)
      assert.ok(shelf.track(next))
      assert.equal(shelf.get(previous), next)
      assert.equal(shelf.entries.size, MAX_DRAFTS)
    } else {
      assert.throws(() => take(panel, false), { code: 'DRAFT_LIMIT' })
      assert.deepEqual([...shelf.entries], before)
      retained()
    }
  }
})

test('最终面板必须保留唯一的本机会话入口，不能用同路径或同 ID 的登记项目代替', async () => {
  const { shelf, panel, review } = await setup()
  const retained = pause(shelf)
  const alternatives = [{ id: alias.id }, { path: '/other/AGENTS.md' }, { scope: 'global' },
    { name: 'CLAUDE.md' }, { directory: '/other' }, { directory: undefined }, { workspaceId: 'w' }]
  for (const bad of [null, undefined, { ...panel, projectIssue: 'unavailable' }, { ...panel, files: [globalRow] },
    { ...panel, files: [entry, entry] }, ...alternatives.map(patch => ({ ...panel, files: [globalRow, { ...entry, ...patch }] }))]) {
    const take = await (await review()).recheck()
    assert.throws(() => take(bad), { code: 'INVALID_FILE' })
    retained()
  }
})

test('项目失效、目录和文件失败均保留草稿；全局文件不受项目失效影响', async () => {
  for (const action of ['project', 'list', 'read']) {
    const { shelf, review, local, files } = await setup()
    const retained = pause(shelf)
    const { recheck } = await review()
    if (action === 'project') local.projectIssue = 'unavailable'
    else files[action] = async () => { throw { code: 'IO_ERROR' } }
    await assert.rejects(recheck(), { code: action === 'project' ? 'STALE_PROPOSAL' : 'IO_ERROR' })
    retained()
  }
  const { local, panel, review } = await setup(globalRow)
  Object.assign(local, { cwd: null, projectRoot: null, projectIssue: 'unavailable', files: [globalRow] })
  assert.equal((await (await review()).recheck())({ ...panel, ...local }).file.id, globalRow.id)
})

test('目录短暂不可用不会误报建议过期，复查成功前保留草稿和手动合并', async () => {
  const { shelf, local, panel, review } = await setup()
  const retained = pause(shelf)
  const { recheck } = await review()
  local.files = [globalRow, { ...entry, status: 'unavailable', size: undefined, reason: 'IO_ERROR' }]
  await assert.rejects(recheck(), { code: 'proposalUnavailable' })
  await assert.rejects(review(), { code: 'proposalUnavailable' })
  retained()
  local.files = [globalRow, entry]
  const take = await (await review()).recheck(false)
  assert.equal(take(panel, false).text, 'suggested')
})

test('两轮成功读取可修复面板旧状态，不恢复不可用的登记别名；已用过的回包失效', async () => {
  const { panel, review, calls } = await setup()
  const unavailable = row => ({ ...row, status: 'unavailable', size: undefined, reason: 'IO_ERROR' })
  panel.files = [globalRow, unavailable(entry)]
  panel.workspaces[0].files = [unavailable(alias)]
  const take = await (await review()).recheck(false)
  const next = take(panel, false)
  assert.deepEqual(calls, ['list', 'suggestion', 'list', 'suggestion', 'confirmSuggestion'])
  const updated = updateFileStatus(panel, next.file)
  assert.equal(targetIssue(next, updated, sessionId), null)
  assert.deepEqual(updated.workspaces[0].files, [unavailable(alias)])
  assert.throws(() => take(), { code: 'STALE_PROPOSAL' })
})

test('面板建议被撤销、替换或改绑时，重读成功的回包也不采用', async () => {
  for (const target of [entry, null]) {
    const { shelf, panel, info, review } = await setup(target)
    const retained = pause(shelf)
    for (const suggestion of [null, { ...info, token: 'other' }, { ...info, kind: 'unknown' }, { ...info, fileId: alias.id }]) {
      const take = await (await review()).recheck(false)
      assert.throws(() => take({ ...panel, suggestion }, false), { code: 'STALE_PROPOSAL' })
      retained()
    }
  }
})

test('规则面板不能丢失、倒退或同版本换内容；新读取的合法更高版本可接收', async () => {
  const { shelf, panel, review } = await setup(null)
  const mine = { ...rulesDoc(panel), rules: rules('mine') }
  shelf.track(mine)
  shelf.pause(mine, { revision: 4, rules: rules('other') }, { choices: ['draft'] })
  const state = shelf.paused(mine).state
  for (const bad of [null, undefined, { ...panel, revision: 4 }, { ...panel, rules: rules('different') }]) {
    const take = await (await review()).recheck()
    assert.throws(() => take(bad), { code: 'STALE_PROPOSAL' })
    assert.equal(shelf.get(mine), mine)
    assert.equal(shelf.paused(mine).state, state)
  }
  const take = await (await review()).recheck()
  const next = take({ ...panel, revision: 2, rules: rules('older') })
  assert.equal(next.revision, 3)
  assert.deepEqual(next.base, panel.rules)
})
