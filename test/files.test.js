import assert from 'node:assert/strict'
import { link, lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test from 'node:test'
import { createFileService } from '../lib/files.js'
import { createManager, rpcHandler } from '../lib/manager.js'
import { searchEndpoints } from '../lib/search.js'
import { fileFormat } from '../lib/format.js'
import { fileInsights } from '../ui/insights.js'
import { fileDoc, payload, targetIssue, updateFileStatus } from '../ui/model.js'
import { createDrafts, openEntry, readComparison, reloadComparison } from '../ui/drafts.js'
import { planMerge } from '../ui/merge.js'
import { bindFileRead, deferredRead, fileReadPlan, keepReadError, readErrors, readRecovery, shownReadErrors, updateSavedStatus } from '../ui/read-retry.js'
import { createFindRunner, findProjects, locateHit, searchScope } from '../ui/find.js'
import { checkedListing, validFileSnapshot } from '../ui/snapshots.js'
import { applyGroups, beginGroups, invalidateProjects, projectIndex } from '../ui/project-state.js'
import { acceptPreview, checkedAction, reviewStamp } from '../ui/review.js'
import { commitDraft } from '../ui/save.js'
import { reuseChange, reusePlan } from '../ui/reuse.js'

const MiB = 1024 * 1024

async function metadata(path) {
  try {
    const st = await lstat(path, { bigint: true })
    const type = st.isSymbolicLink() ? 'symlink' : st.isDirectory() ? 'directory' : st.isFile() ? 'file' : 'other'
    return { type, version: `${st.ino}:${st.mtimeNs}:${st.size}`, size: Number(st.size) }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

async function fixture(t) {
  const base = await realpath(tmpdir())
  const root = await mkdtemp(join(base, 'dsh-prompt-manager-test-'))
  t.after(async () => {
    assert.equal(dirname(resolve(root)), base)
    assert.ok(root.startsWith(join(base, 'dsh-prompt-manager-test-')))
    await rm(root, { recursive: true, force: true })
  })
  const homes = { dshHome: join(root, 'dsh'), agentsHome: join(root, 'shared') }
  const repo = join(root, 'project')
  const cwd = join(repo, '子目录')
  await mkdir(cwd, { recursive: true })
  await writeFile(join(repo, '.git'), 'gitdir: ../worktree')
  const state = { cwd, remote: undefined, guards: [] }
  const fs = {
    sandboxMode: 'read-only',
    lstat: metadata,
    async resolve(path) {
      return { displayPath: path, targetKey: 'opaque:' + path }
    },
    processPath: target => target.displayPath,
    stat: target => metadata(target.displayPath),
    async readBytes(target, signal, maxBytes) {
      assert.equal(maxBytes, MiB)
      const bytes = await readFile(target.displayPath)
      if (bytes.length > maxBytes) throw Object.assign(new Error(), { code: 'FS_TOO_LARGE' })
      return bytes
    },
    async writeBytes(target, bytes, guard) {
      const path = target.displayPath
      assert.ok(path.startsWith(root + (process.platform === 'win32' ? '\\' : '/')))
      state.guards.push(guard)
      await state.beforeWrite?.(path)
      const info = await metadata(path)
      if (guard.kind === 'createIfAbsent') {
        if (info) throw Object.assign(new Error(), { code: 'FS_NOT_OBSERVED' })
        await mkdir(dirname(path), { recursive: true })
      } else {
        assert.equal(guard.kind, 'replaceIfVersion')
        if (!info || info.version !== guard.version) throw Object.assign(new Error(), { code: 'FS_STALE_VERSION' })
      }
      await writeFile(path, bytes)
      return { version: (await metadata(path)).version, operation: info ? 'update' : 'create' }
    },
  }
  const ctx = {
    fs,
    get: name => name === 'sandboxPolicy' ? ctx.sandboxPolicy : undefined,
    sandboxPolicy: { resolve: ({ session } = {}) => ({ mode: 'danger-full-access', workspaceRoot: root, sessionId: session?.id }) },
    sessions: { get: id => ['s', 'other'].includes(id) ? { id } : undefined },
    workingDirectory: { get: () => state.cwd, host: () => state.remote },
  }
  return { root, homes, repo, cwd, state, ctx, service: createFileService(ctx, homes) }
}

test('两处全局与最近 .git 到工作目录的逐层默认候选；无标记时不向上开放', async t => {
  const { service, homes, state, repo, cwd, root, ctx } = await fixture(t)
  const result = await service.list('s')
  assert.equal(result.cwd, cwd)
  assert.equal(result.projectRoot, repo)
  assert.equal(result.projectIssue, null)
  const names = ['AGENTS.md', 'CLAUDE.md', 'AGENTS.local.md', 'CLAUDE.local.md']
  assert.deepEqual(result.files.map(f => f.path), [
    join(homes.dshHome, 'AGENTS.md'), join(homes.agentsHome, 'AGENTS.md'),
    ...[repo, cwd].flatMap(dir => names.map(name => join(dir, name))),
  ])
  assert.ok(result.files.every(f => f.status === 'missing'))
  state.cwd = root
  ctx.fs.lstat = path => path.endsWith('.git') ? undefined : metadata(path)
  const unmarked = await service.list('s')
  assert.equal(unmarked.projectRoot, root)
  assert.equal(unmarked.files.length, 6)
})

test('缺失、不可用或远程会话只开放本机全局；根标记读取失败不越级', async t => {
  const { service, state, ctx, cwd } = await fixture(t)
  async function globalsOnly(id, reason) {
    const result = await service.list(id)
    assert.equal(result.projectIssue, reason)
    assert.equal(result.cwd, null)
    assert.equal(result.projectRoot, null)
    assert.equal(result.files.length, 2)
    assert.ok(result.files.every(f => f.scope === 'global'))
  }
  await globalsOnly(null, 'no-session')
  await globalsOnly('closed', 'unavailable')
  state.remote = { id: 'remote', cwd }
  await globalsOnly('s', 'remote')
  state.remote = undefined
  ctx.fs.lstat = path => {
    if (path === join(cwd, '.git')) throw Object.assign(new Error(), { code: 'FS_PERMISSION_DENIED' })
    return metadata(path)
  }
  await globalsOnly('s', 'unavailable')
})

test('预览不创建全局目录；首次写入和后续保存都有版本保护，id 稳定', async t => {
  const { service, state } = await fixture(t)
  const [file] = (await service.list(null)).files
  assert.deepEqual(await service.read(null, file.id), { ...file, text: '', version: null, format: fileFormat('') })
  assert.deepEqual(await service.preview(null, file.id, null, '规则\r\n'), { before: '', after: '规则\n', change: 'create', size: 7, format: fileFormat('规则\n') })
  assert.equal(await metadata(file.directory), undefined)
  const first = await service.save(null, file.id, null, '规则\r\n')
  assert.equal(first.size, 7)
  assert.equal(first.status, 'exists')
  assert.deepEqual(await service.read('s', file.id), first)
  const second = await service.save(null, file.id, first.version, '新规则')
  assert.deepEqual(await service.read(null, file.id), second)
  assert.deepEqual(state.guards, [{ kind: 'createIfAbsent' }, { kind: 'replaceIfVersion', version: first.version }])
  await assert.rejects(service.preview(null, file.id, first.version, ''), { code: 'STALE_VERSION' })
  await assert.rejects(service.save(null, file.id, null, ''), { code: 'STALE_VERSION' })
})

test('保留 BOM、CRLF 和混合换行，不增删结尾换行', async t => {
  const { service } = await fixture(t)
  const file = (await service.list('s')).files.at(-1)
  await writeFile(file.path, '\uFEFF第一行\r\n二\n三\r四')
  const opened = await service.read('s', file.id)
  assert.equal(opened.text, '第一行\n二\n三\n四')
  const next = await service.save('s', file.id, opened.version, '甲\n乙\n丙\n丁\n')
  assert.equal(await readFile(file.path, 'utf8'), '\uFEFF甲\r\n乙\n丙\r丁\r\n')
  assert.deepEqual(await service.read('s', file.id), next)
})

test('44–45 自检、主机预览、落盘和重读的字节数及格式一致，超限不会写入', async t => {
  const { service, state } = await fixture(t)
  const { id, path } = (await service.list('s')).files.at(-1)
  await writeFile(path, '\uFEFF1\r\n2\n3\r4')
  let file = await service.read('s', id)
  for (const text of ['首\n🙂\n第三\n\n', '单行\n', '汉字\n'.repeat(3), '']) {
    const report = fileInsights(file.format, text)
    const preview = await service.preview('s', id, file.version, text)
    file = await service.save('s', id, file.version, text)
    assert.equal(preview.size, report.size)
    assert.equal(file.size, (await readFile(path)).length)
    assert.equal(file.size, report.size)
    assert.deepEqual(file.format, preview.format)
    assert.deepEqual(file, await service.read('s', id))
  }
  const text = 'a'.repeat(MiB - 2)
  assert.equal(fileInsights(file.format, text).details.over, 1)
  await assert.rejects(service.save('s', id, file.version, text), { code: 'TOO_LARGE' })
  assert.equal(state.guards.length, 4)
  assert.equal(await readFile(path, 'utf8'), '\uFEFF')
})

test('复用预检与独立文件的主机预览、实际落盘大小一致，来源只读，超限时不提交', async t => {
  const { service, state } = await fixture(t)
  const [target, source] = (await service.list('s')).files.slice(-2)
  const input = '第一行\n🙂\n\n尾\n'
  await writeFile(source.path, input)
  const saved = await service.read('s', source.id)
  for (const action of ['replace', 'append']) {
    await writeFile(target.path, '\uFEFF甲\r\n乙\n丙\r丁')
    const opened = await service.read('s', target.id)
    const doc = { ...fileDoc(opened, 's'), text: 'draft\n' }
    const plan = reusePlan(doc, saved)
    const { after } = reuseChange(doc, saved, action, true)
    const args = ['s', target.id, opened.version, after.text]
    assert.equal((await service.preview(...args)).size, plan[action + 'Bytes'])
    assert.equal((await service.save(...args)).size, plan[action + 'Bytes'])
    assert.equal((await readFile(target.path)).length, plan[action + 'Bytes'])
    assert.equal((await service.read('s', target.id)).text, after.text)
    assert.deepEqual(await service.read('s', source.id), saved)
  }
  const doc = fileDoc(await service.read('s', target.id), 's')
  const large = { ...saved, text: 'x'.repeat(MiB - 2) }
  assert.equal(reuseChange(doc, large, 'replace', true), null)
  await assert.rejects(service.preview('s', target.id, doc.file.version, large.text), { code: 'TOO_LARGE' })
  assert.equal(state.guards.length, 2)
  assert.equal(await readFile(source.path, 'utf8'), input)
})

test('拒绝伪造的路径和切换会话、目录或项目根前的 id', async t => {
  const { cwd, repo, service, state } = await fixture(t)
  const file = (await service.list('s')).files[2]
  for (const id of [file.path, '../AGENTS.md', '', null, {}]) {
    await assert.rejects(service.read('s', id), { code: 'INVALID_FILE' })
  }
  await assert.rejects(service.save('other', file.id, null, 'x'), { code: 'INVALID_FILE' })
  state.cwd = repo
  await assert.rejects(service.read('s', file.id), { code: 'INVALID_FILE' })
  state.cwd = cwd
  await mkdir(join(cwd, '.git'))
  await assert.rejects(service.save('s', file.id, null, 'x'), { code: 'INVALID_FILE' })
  assert.equal(state.guards.length, 0)
})

test('拒绝目录、链接、硬链接及规范化后越界的目标', async t => {
  const { service, homes, root, ctx, state } = await fixture(t)
  const [global, , a, b, c] = (await service.list('s')).files
  const outside = join(root, 'outside')
  await mkdir(outside)
  await symlink(outside, homes.dshHome, process.platform === 'win32' ? 'junction' : 'dir')
  await mkdir(a.path)
  await writeFile(b.path, 'original')
  await link(b.path, join(outside, 'copy'))
  ctx.fs.processPath = target => target.displayPath === c.path ? join(outside, c.name) : target.displayPath
  const listed = await service.list('s')
  for (const file of [global, a, b, c]) {
    const code = file === a ? 'NOT_FILE' : 'UNSAFE_PATH'
    assert.equal(listed.files.find(f => f.id === file.id).reason, code)
    await assert.rejects(service.save('s', file.id, null, 'x'), { code })
  }
  assert.deepEqual(state.guards, [])
})

test('严格拒绝损坏的 UTF-8、空字符、孤立代理项及超限的文件与提案', async t => {
  const { service, state } = await fixture(t)
  const [global, , file] = (await service.list('s')).files
  for (const bytes of [Buffer.from([0xff]), Buffer.from([0x61, 0, 0x62])]) {
    await writeFile(file.path, bytes)
    await assert.rejects(service.read('s', file.id), { code: 'INVALID_TEXT' })
  }
  await writeFile(file.path, Buffer.alloc(MiB + 1))
  await assert.rejects(service.read('s', file.id), { code: 'TOO_LARGE' })
  for (const text of ['\ud800', 'a\0', 1]) {
    await assert.rejects(service.preview(null, global.id, null, text), { code: 'INVALID_TEXT' })
  }
  await assert.rejects(service.save(null, global.id, null, '中'.repeat(MiB / 2)), { code: 'TOO_LARGE' })
  assert.equal(state.guards.length, 0)
})

test('版本未变但读到的字节数不符，拒绝读取、预览和写入，不能用有效 UTF-8 前缀作基准', async t => {
  const { service, state, ctx } = await fixture(t)
  const { id, path } = (await service.list('s')).files[2]
  const original = '\uFEFF前缀\r\n正文'
  await writeFile(path, original)
  const { version } = await service.read('s', id)
  for (const wrong of ['', '\uFEFF前缀\r\n', original + 'x']) {
    ctx.fs.readBytes = async () => Buffer.from(wrong)
    await assert.rejects(service.read('s', id), { code: 'STALE_VERSION' })
    await assert.rejects(service.preview('s', id, version, 'draft'), { code: 'STALE_VERSION' })
    await assert.rejects(service.save('s', id, version, 'draft'), { code: 'STALE_VERSION' })
  }
  assert.deepEqual(state.guards, [])
  assert.equal(await readFile(path, 'utf8'), original)
})

test('版本采样滞后时仍检查读取前后和发布后的实际文件长度，不重复写入', async t => {
  const { service, state, ctx } = await fixture(t)
  const { id, path } = (await service.list('s')).files[2]
  await writeFile(path, 'base')
  let sampled = await metadata(path)
  ctx.fs.stat = async () => sampled
  ctx.fs.readBytes = async () => {
    const bytes = await readFile(path)
    await writeFile(path, 'changed after read')
    return bytes
  }
  await assert.rejects(service.save('s', id, sampled.version, 'mine'), { code: 'STALE_VERSION' })
  assert.equal(state.guards.length, 0)
  sampled = await metadata(path)
  const write = ctx.fs.writeBytes
  ctx.fs.writeBytes = async (...args) => {
    const result = await write(...args)
    sampled = await metadata(path)
    return result
  }
  ctx.fs.readBytes = async () => {
    const bytes = await readFile(path)
    if (state.guards.length) await writeFile(path, 'external')
    return bytes
  }
  await assert.rejects(service.save('s', id, sampled.version, 'mine'), { code: 'STALE_VERSION' })
  assert.equal(state.guards.length, 1)
  assert.equal(await readFile(path, 'utf8'), 'external')
})

test('读取期间变化以及发布时的并发创建、覆盖均报冲突，不覆盖新内容', async t => {
  const { service, ctx, state } = await fixture(t)
  const file = (await service.list('s')).files[2]
  state.beforeWrite = path => writeFile(path, 'external')
  await assert.rejects(service.save('s', file.id, null, 'mine'), { code: 'STALE_VERSION' })
  const opened = await service.read('s', file.id)
  state.beforeWrite = path => writeFile(path, 'external replacement')
  await assert.rejects(service.save('s', file.id, opened.version, 'mine'), { code: 'STALE_VERSION' })
  assert.equal(await readFile(file.path, 'utf8'), 'external replacement')
  const rawRead = ctx.fs.readBytes
  ctx.fs.readBytes = async (...args) => {
    const data = await rawRead(...args)
    await writeFile(file.path, 'changed during read')
    return data
  }
  await assert.rejects(service.read('s', file.id), { code: 'STALE_VERSION' })
})

async function projectsFixture(t) {
  const local = await fixture(t)
  const { ctx, cwd, repo, homes, root } = local
  const inactive = join(root, 'inactive')
  await mkdir(join(inactive, '.git'), { recursive: true })
  await mkdir(join(homes.dshHome, '.git'), { recursive: true })
  const registry = new Map([
    ['quiet', { id: 'quiet', path: inactive, title: '同名', sessionIds: [] }],
    ['lost', { id: 'lost', path: join(root, 'missing'), title: '已迁移' }],
    ['s', { id: 's', path: cwd, title: '同名' }],
    ['root', { id: 'root', path: repo, title: '仓库根目录' }],
    ['home', { id: 'home', path: homes.dshHome, title: '全局位置' }],
  ])
  ctx.workspaceRegistry = { list: () => [...registry.values()], get: id => registry.get(id) }
  return { ...local, inactive, registry }
}

async function environmentFixture(t) {
  const local = await projectsFixture(t)
  const { ctx, registry } = local, paths = new Map()
  for (const [id, row] of registry) {
    paths.set('env-' + id, row.path)
    registry.set(id, { id, title: row.title, defaultEnvironmentId: 'env-' + id })
  }
  ctx.workspaceRegistry.environments = { mainDirectory(id) {
    if (!paths.has(id)) throw Error('private registry details')
    return paths.get(id)
  } }
  ctx.workspaceRegistry.resolveBySession = id => registry.get(id)
  return { ...local, paths }
}

test('DSH 0.4 从默认环境读取主目录，索引、批量、读写和检索使用同一登记身份', async t => {
  const { service, state, cwd, inactive, paths, registry, ctx } = await environmentFixture(t)
  paths.set('env-root', cwd)
  registry.get('root').title = '同名'
  const api = createManager({ global: { get: () => ({ revision: 0, rules: [] }) } }, service).owner
  assert.equal((await service.list('s')).currentWorkspaceId, 's')
  const { workspaces: index } = await api.projectIndex({})
  assert.deepEqual(index.map(row => row.path), [...paths.values()])
  assert.equal(state.guards.length, 0)
  const { workspaces: [quiet, a, b] } = await api.projectBatch({ workspaceIds: ['quiet', 's', 'root'] })
  assert.equal(quiet.projectRoot, inactive)
  assert.equal(a.files[0].path, b.files[0].path)
  assert.notEqual(a.files[0].id, b.files[0].id)
  assert.equal((await service.listProjects(null))[0].path, inactive)
  const target = { workspaceId: 'quiet', id: quiet.files[0].id }
  const edit = { ...target, version: null, text: '已授权' }
  assert.equal((await api.previewProjectFile(edit)).change, 'create')
  const saved = await api.saveProjectFile({ ...edit, policySessionId: 's' })
  assert.equal(saved.path, join(inactive, 'AGENTS.md'))
  assert.deepEqual(await api.readProjectFile(target), saved)
  ctx.fs.readBytes = (target, signal, budget) => {
    assert.equal(budget, saved.size)
    assert.equal(target.displayPath, saved.path)
    return readFile(target.displayPath, { signal })
  }
  const page = await api.searchNext(await api.searchStart({ workspaceIds: ['quiet'], scopeKeys: [index[0].scopeKey], query: '授权' }))
  assert.deepEqual(page.hits.map(hit => hit.path), [saved.path])
  assert.equal(state.guards.length, 1)
})

function ownerCall(service) {
  const rpc = rpcHandler(createManager({ global: { get: () => ({ revision: 0, rules: [] }) } }, service))
  return async (name, input) => {
    const result = await rpc(name, input, undefined, { principal: { kind: 'owner' } })
    const reply = JSON.parse(JSON.stringify(result))
    if (!reply.ok) throw reply.error
    return reply.value
  }
}

test('当前草稿核对与另一文件打开先后失败，按各自入口恢复，不用目录大小替代版本', async t => {
  const { service, state, repo } = await environmentFixture(t)
  const a = join(repo, 'AGENTS.md'), b = join(repo, 'CLAUDE.md')
  await writeFile(a, 'base')
  await writeFile(b, Buffer.from([0xff]))
  const call = ownerCall(service), shelf = createDrafts()
  const listing = checkedListing(await call('list', { sessionId: 's' }))
  const entry = path => listing.files.find(row => row.path === path)
  const { next } = await openEntry(shelf, entry(a), 's', call)
  const doc = { ...next, text: 'mine' }
  shelf.track(doc)
  await rename(a, join(repo, 'previous'))
  await writeFile(a, Buffer.alloc(MiB + 1))
  await assert.rejects(readComparison(doc, 's', call), { code: 'TOO_LARGE' })
  const failure = { verify: true, file: doc.file, code: 'TOO_LARGE' }
  const first = readErrors(doc, {}, failure)
  await assert.rejects(openEntry(shelf, entry(b), 's', call), { code: 'INVALID_TEXT' })
  const both = readErrors(doc, first, { file: entry(b), code: 'INVALID_TEXT' })
  assert.equal(both.active, failure)
  const other = readRecovery(doc, listing, null, both.request)
  assert.equal(other.action, 'retryOpen')
  assert.equal(other.file.path, b)
  const edited = { ...doc, text: 'keep editing' }
  shelf.track(edited)
  const pending = readErrors(edited, both, null)
  const check = readRecovery(edited, listing, null, pending.active)
  assert.equal(check.action, 'retryVerify')
  assert.equal(check.retry.doc, edited)
  assert.equal(fileReadPlan(edited, entry(a), pending.active).action, 'verify')
  await assert.rejects(readComparison(check.retry.doc, 's', call), { code: 'TOO_LARGE' })
  const repeated = readErrors(edited, pending, failure)
  assert.equal(repeated.request, both.request)
  await writeFile(a, 'next')
  const fresh = await readComparison(check.retry.doc, 's', call)
  assert.equal(fresh.size, entry(a).size)
  const checked = readErrors(edited, repeated, null, fresh)
  assert.equal(checked.active, null)
  assert.equal(shelf.issue(edited, fresh), 'STALE_VERSION')
  assert.equal(checked.request, both.request)
  await writeFile(b, 'ready')
  const retry = readRecovery(edited, listing, null, checked.request)
  assert.equal(retry.file, entry(b))
  const recovered = await openEntry(shelf, retry.retry.file, 's', call)
  assert.equal(recovered.next.text, 'ready')
  assert.equal(keepReadError(edited, pending.active, recovered.value), failure)
  assert.equal(readErrors(edited, checked, null, recovered.value).request, null)
  assert.equal(shelf.last(), edited)
  assert.equal(state.guards.length, 0)
})

test('文件合并期间另一文件的重试不被重读失败、取消、生成或采用操作误清除', async t => {
  const { service, state, repo } = await environmentFixture(t)
  const a = join(repo, 'AGENTS.md'), b = join(repo, 'CLAUDE.md')
  await writeFile(a, 'base')
  await writeFile(b, Buffer.from([0xff]))
  const call = ownerCall(service), shelf = createDrafts()
  const listing = checkedListing(await call('list', { sessionId: 's' }))
  const row = path => listing.files.find(file => file.path === path)
  const { next } = await openEntry(shelf, row(a), 's', call)
  const doc = { ...next, text: 'draft' }
  shelf.track(doc)
  await assert.rejects(openEntry(shelf, row(b), 's', call), { code: 'INVALID_TEXT' })
  const request = { file: row(b), code: 'INVALID_TEXT' }
  const pending = readErrors(doc, {}, request)
  await writeFile(a, 'external')
  const latest = await readComparison(doc, 's', call)
  const compared = readErrors(doc, pending, null, latest)
  const plan = planMerge(doc, latest), choices = [{ text: 'manual' }]
  shelf.pause(doc, latest, { plan, choices })
  await rename(a, join(repo, 'stored'))
  await writeFile(a, Buffer.from([0xff]))
  await assert.rejects(reloadComparison(doc, latest, 's', call, true), { code: 'INVALID_TEXT' })
  const denied = readErrors(doc, compared, { code: 'INVALID_TEXT', label: 'adoptFailed' })
  assert.equal(shelf.paused(doc, latest).state.choices, choices)
  assert.equal(denied.request, request)
  const merged = plan.resolve(choices)
  assert.equal(merged.text, 'manual')
  assert.equal(payload(merged).version, latest.version)
  await writeFile(a, 'newer')
  const reload = await reloadComparison(doc, latest, 's', call)
  assert.equal(reload.next.text, 'newer')
  for (const [target, accepted] of [[doc], [merged], [reload.next, reload.fresh]]) {
    const errors = shownReadErrors(doc, target, denied, { accepted })
    assert.equal(errors.operation, undefined)
    const recovery = readRecovery(target, listing, null, errors.request)
    assert.equal(recovery.action, 'retryOpen')
    assert.equal(recovery.retry.file, row(b))
  }
  shelf.finish(doc); shelf.track(merged)
  await writeFile(b, 'ready')
  const opened = await openEntry(shelf, request.file, 's', call)
  assert.deepEqual(shownReadErrors(merged, opened.next, denied, { accepted: opened.value }), {})
  assert.equal(shelf.last(), merged)
  assert.equal(await readFile(a, 'utf8'), 'newer')
  assert.equal(state.guards.length, 0)
})

test('当前文件检查通过及保存后仍可重试另一文件，不转移保存目标', async t => {
  const { service, state, repo } = await environmentFixture(t)
  const a = join(repo, 'AGENTS.md'), b = join(repo, 'CLAUDE.md')
  await writeFile(a, 'initial')
  await writeFile(b, Buffer.from([0xff]))
  const call = ownerCall(service), shelf = createDrafts()
  const listing = checkedListing(await call('list', { sessionId: 's' }))
  const row = path => listing.files.find(file => file.path === path)
  const { next } = await openEntry(shelf, row(a), 's', call)
  const doc = { ...next, text: 'changed' }
  shelf.track(doc)
  await assert.rejects(openEntry(shelf, row(b), 's', call), { code: 'INVALID_TEXT' })
  const failed = { file: row(b), code: 'INVALID_TEXT' }
  const both = readErrors(doc, { active: deferredRead(doc) }, failed)
  const view = { doc, listing, sessionId: 's' }
  const preview = await call('previewFile', payload(doc))
  const ready = acceptPreview(reviewStamp(view, shelf), view, shelf, preview)
  const checked = readErrors(ready.doc, both, null, ready.doc.file)
  assert.equal(checked.active, null)
  assert.equal(checked.request, failed)
  assert.equal(checkedAction(ready.checked, { ...view, ...ready, mode: 'diff' }, shelf), 'save')
  const { value } = await commitDraft(ready.doc, 's', call)
  assert.ok(shelf.forget(ready.doc))
  const saved = fileDoc(value, 's')
  const recovery = readRecovery(saved, listing, null, readErrors(saved, checked, null, value).request)
  assert.equal(recovery.file, row(b))
  assert.equal(recovery.action, 'retryOpen')
  assert.equal(await readFile(a, 'utf8'), 'changed')
  assert.deepEqual(await readFile(b), Buffer.from([0xff]))
  assert.equal(state.guards.length, 1)
})

test('目录恢复后仍需核对同大小草稿；失联前返回的正文不能替代重读', async t => {
  const { service, state, repo, paths } = await environmentFixture(t)
  const path = join(repo, 'AGENTS.md')
  await writeFile(path, 'old')
  const call = ownerCall(service), shelf = createDrafts()
  let listing = { files: [], workspaces: projectIndex((await call('projectIndex', {})).workspaces, 1) }
  const probe = async retry => {
    const request = { workspaceIds: ['root'], retry }
    listing = beginGroups(listing, request)
    const result = await call('projectBatch', { workspaceIds: request.workspaceIds })
    listing = applyGroups(listing, result.workspaces, request)
  }
  await probe(false)
  const row = () => listing.workspaces.find(group => group.workspaceId === 'root').files.find(file => file.path === path)
  const { next } = await openEntry(shelf, row(), 's', call)
  const doc = { ...next, text: 'unsaved' }
  shelf.track(doc)
  const validate = bindFileRead(doc.file, listing), old = await readComparison(doc, 's', call)
  paths.delete('env-root')
  await probe(true)
  const pending = deferredRead(doc)
  const recover = () => readRecovery(doc, listing, targetIssue(doc, listing, 's'), pending)
  assert.equal(recover().action, 'retryProject')
  await rename(path, join(repo, 'previous'))
  await writeFile(path, 'new')
  paths.set('env-root', repo)
  await probe(true)
  assert.throws(() => validate(old, listing), { code: 'workspaceChanged' })
  assert.equal(row().size, old.size)
  assert.equal(targetIssue(doc, listing, 's'), null)
  assert.equal(recover().action, 'retryVerify')
  assert.equal(recover().label, 'notVerified')
  assert.equal(fileReadPlan(doc, row(), pending).action, 'verify')
  const accept = bindFileRead(doc.file, listing)
  const fresh = await readComparison(recover().retry.doc, 's', call)
  accept(fresh, listing)
  assert.equal(shelf.issue(doc, fresh), 'STALE_VERSION')
  assert.equal(shelf.last(), doc)
  assert.equal(state.guards.length, 0)
})

test('通过所有者接口加载共享文件，预览前后失联保留草稿，重试后重新检查并只写一次', async t => {
  const { service, state, paths, repo } = await environmentFixture(t)
  const path = join(repo, 'AGENTS.md')
  await writeFile(path, '\uFEFF初稿\r\n下一行\n')
  const call = ownerCall(service)
  const local = checkedListing(await call('list', { sessionId: 's' }))
  let listing = { ...local, workspaces: projectIndex((await call('projectIndex', {})).workspaces, 1) }
  async function probe(workspaceIds, retry = false) {
    const request = { workspaceIds, retry }
    const waiting = beginGroups(listing, request)
    listing = applyGroups(waiting, (await call('projectBatch', { workspaceIds })).workspaces, request)
  }
  await probe(listing.workspaces.map(item => item.workspaceId))
  const project = id => listing.workspaces.find(item => item.workspaceId === id)
  assert.equal(project('lost').projectIssue, 'unavailable')
  const shared = () => [localEntry(listing), localEntry(project('s')), localEntry(project('root'))]
  function localEntry(group) { return group.files.find(item => item.path === path) }
  assert.equal(new Set(shared().map(entry => entry.id)).size, 3)
  const shelf = createDrafts()
  const { next } = await openEntry(shelf, localEntry(project('s')), 's', call)
  const doc = { ...next, text: '新稿🌲\n第二行\n' }
  shelf.track(doc)
  const view = () => ({ doc, sessionId: 's', listing, latest: null })
  const stamp = reviewStamp(view(), shelf)
  const preview = await call('previewProjectFile', payload(doc))
  const cwd = paths.get('env-s')
  paths.delete('env-s')
  await probe(['s'], true)
  assert.equal(project('s').scopeUnavailable, true)
  paths.set('env-s', cwd)
  await probe(['s'], true)
  assert.throws(() => acceptPreview(stamp, view(), shelf, preview), { code: 'reviewExpired' })
  assert.equal(shelf.last(), doc)
  assert.equal(state.guards.length, 0)
  const fresh = await call('previewProjectFile', payload(doc))
  const ready = acceptPreview(reviewStamp(view(), shelf), view(), shelf, fresh)
  assert.equal(checkedAction(ready.checked, { ...view(), ...ready, mode: 'diff' }, shelf), 'save')
  const { value } = await commitDraft(ready.doc, 's', call)
  assert.ok(validFileSnapshot(value))
  assert.equal(updateSavedStatus(listing, value, stamp), listing)
  listing = updateSavedStatus(listing, value, ready.checked)
  assert.equal(state.guards.length, 1)
  assert.equal(await readFile(path, 'utf8'), '\uFEFF新稿🌲\r\n第二行\n')
  for (const entry of shared()) {
    assert.equal(entry.size, fresh.size)
    assert.ok(!('text' in entry) && !('version' in entry))
  }
})

async function searchFixture(t) {
  const local = await environmentFixture(t)
  const { ctx, service, repo, cwd } = local
  const shared = join(repo, 'AGENTS.md'), child = join(cwd, 'AGENTS.md')
  // Four shared candidates fill the first page. The nested file must wait for the next RPC.
  await writeFile(shared, '\uFEFF前言\r\n🔎Test\r\n')
  await writeFile(join(repo, 'CLAUDE.md'), Buffer.from([0xff]))
  await writeFile(join(repo, 'AGENTS.local.md'), '')
  await writeFile(join(repo, 'CLAUDE.local.md'), '其他内容')
  await writeFile(child, '子目录 TEST')
  const reads = []
  ctx.fs.readBytes = async (target, signal, budget) => {
    reads.push(target.displayPath)
    const bytes = await readFile(target.displayPath, { signal })
    if (budget !== MiB) assert.equal(budget, bytes.length)
    return bytes
  }
  const call = ownerCall(service)
  const index = projectIndex((await call('projectIndex', {})).workspaces, 1)
  const request = { workspaceIds: ['root', 's'] }
  const waiting = beginGroups({ workspaces: index }, request)
  const listing = applyGroups(waiting, (await call('projectBatch', request)).workspaces, request)
  const projects = findProjects(listing)
  const checked = new Map(request.workspaceIds.map(id => [id, projects.get(id).path]))
  const { workspaceIds, status } = searchScope(listing, projects, checked)
  assert.equal(status, null)
  const input = { workspaceIds, scopeKeys: workspaceIds.map(id => projects.get(id).scopeKey), query: 'test', caseSensitive: false }
  return { ...local, shared, child, reads, call, listing, projects, checked, input }
}

test('所有者检索跨页去重，打开共享命中时沿用另一项目的草稿并按草稿正文重新定位', async t => {
  const { shared, child, call, projects, input, state } = await searchFixture(t)
  const entry = id => projects.get(id).files.find(file => file.path === shared)
  const shelf = createDrafts()
  const { next: original } = await openEntry(shelf, entry('s'), 's', call)
  const prefix = '草稿新增一行\n前言\n🔎'
  const draft = { ...original, text: prefix + 'Test\n' }
  assert.ok(shelf.track(draft))

  const states = []
  await createFindRunner().run(call, input, result => states.push(result))
  assert.deepEqual(states.map(item => item.running), [true, true, false])
  const result = states.at(-1)
  assert.equal(result.stats.duplicates, 4)
  assert.equal(result.stats.files, 5)
  assert.deepEqual(result.skipped.map(item => item.reason), ['INVALID_TEXT'])
  assert.deepEqual(result.hits.map(hit => [hit.path, hit.workspaceId]), [[shared, 'root'], [child, 's']])
  const [hit] = result.hits
  assert.equal(hit.id, entry('root').id)
  assert.notEqual(hit.id, draft.file.id)
  assert.equal(hit.version, draft.file.version)
  assert.deepEqual([hit.line, hit.column], [2, 3])

  const { next, value, issue } = await openEntry(shelf, hit, 's', call)
  assert.equal(issue, null)
  assert.equal(value.text, '前言\n🔎Test\n')
  assert.equal(next.text, draft.text)
  assert.equal(next.file.id, hit.id)
  assert.equal(next.file.workspaceId, 'root')
  assert.ok(shelf.track(next))
  assert.equal(shelf.entries.size, 1)
  assert.equal(shelf.get(draft), next)
  assert.deepEqual(locateHit(hit, next.text, input.query, input.caseSensitive, false),
    { start: prefix.length, end: prefix.length + input.query.length })

  await writeFile(shared, '外部版本')
  const stale = await openEntry(shelf, hit, 's', call)
  assert.equal(stale.issue, 'STALE_VERSION')
  assert.equal(stale.next.text, draft.text)
  assert.equal(stale.next.file.version, hit.version)
  assert.notEqual(stale.value.version, hit.version)
  await assert.rejects(call('previewProjectFile', payload(stale.next)), { code: 'STALE_VERSION' })
  assert.equal(state.guards.length, 0)
})

for (const removed of [true, false]) {
  test(`所有者检索翻页前首项目${removed ? '被移除' : '暂时失联'}，清空旧命中和跳过项且不误伤共享项目`, async t => {
    const { shared, child, reads, call, listing, projects, checked, input, registry, paths } = await searchFixture(t)
    const states = []
    await createFindRunner().run(call, input, result => {
      states.push(result)
      if (result.running && result.stats) {
        if (removed) registry.delete('root')
        else paths.delete('env-root')
      }
    })
    assert.equal(states.length, 3)
    const [, first, failure] = states
    assert.deepEqual(first.hits.map(hit => hit.path), [shared])
    assert.equal(first.skipped.length, 1)
    assert.equal(reads.includes(child), false)
    assert.deepEqual(failure, removed ? { error: 'findScopeChanged', changedWorkspaceIds: ['root'] }
      : { error: 'findScopeUnavailable', unavailableWorkspaceIds: ['root'] })
    const updated = invalidateProjects(listing, projects, failure)
    const remaining = findProjects(updated)
    assert.equal(remaining.get('s'), projects.get('s'))
    assert.deepEqual(searchScope(updated, remaining, checked), { workspaceIds: removed ? ['s'] : [], status: failure.error })
    await assert.rejects(openEntry(createDrafts(), first.hits[0], 's', call), { code: 'INVALID_FILE' })
  })
}

test('初次索引后，重试和检索只查询给定登记 ID，既不遍历也不复用过时的主目录', async t => {
  const { service, ctx, paths, repo } = await environmentFixture(t)
  const api = createManager({ global: { get: () => ({ revision: 0, rules: [] }) } }, service).owner
  const { workspaces: [first] } = await api.projectIndex({})
  const registry = ctx.workspaceRegistry, get = registry.get
  const requested = []
  registry.list = () => assert.fail('full registry scan')
  registry.get = id => { requested.push(id); return get(id) }
  const workspaceIds = ['quiet', 'quiet']
  const { workspaces } = await api.projectBatch({ workspaceIds })
  assert.equal(workspaces.length, 1)
  assert.equal(workspaces[0].scopeKey, first.scopeKey)
  assert.deepEqual(requested.splice(0), Array(4).fill('quiet'))
  const args = { workspaceIds, scopeKeys: [first.scopeKey, first.scopeKey], query: 'x' }
  await api.searchCancel(await api.searchStart(args))
  assert.deepEqual(requested.splice(0), ['quiet'])
  paths.set('env-quiet', repo)
  await assert.rejects(api.searchStart(args), { code: 'INVALID_FILE' })
  assert.deepEqual(requested, ['quiet'])
})

test('环境不可用不能退回遗留路径；异常仅影响自身，修复后重新探测', async t => {
  const { service, registry, paths, inactive, state, ctx } = await environmentFixture(t)
  const old = (await service.describeProject('quiet')).files[0]
  registry.get('quiet').path = inactive
  const environments = ctx.workspaceRegistry.environments
  for (const invalid of [null, '', 'relative', undefined, { path: inactive }]) {
    if (invalid === undefined) paths.delete('env-quiet')
    else paths.set('env-quiet', invalid)
    assert.equal(service.indexProjects()[0].path, '')
    const rows = await service.listProjects(null)
    assert.equal(rows[0].projectIssue, 'unavailable')
    assert.deepEqual(rows[0].files, [])
    assert.equal(rows[2].projectIssue, null)
    await assert.rejects(service.save('s', old.id, null, 'x', 'quiet'), { code: 'INVALID_FILE' })
  }
  ctx.workspaceRegistry.environments = undefined
  assert.equal(service.indexProjects()[0].path, '')
  ctx.workspaceRegistry.environments = environments
  paths.set('env-quiet', inactive)
  assert.equal((await service.describeProject('quiet')).files[0].id, old.id)
  assert.equal(state.guards.length, 0)
})

test('主目录在检索前或读写中变化时拒绝旧选择，不读取新目录或写入旧目录', async t => {
  const { service, paths, repo, ctx, state, inactive } = await environmentFixture(t)
  const api = searchEndpoints(service)
  const initial = service.indexProjects()[0]
  assert.match(initial.scopeKey, /^[a-f0-9]{64}$/)
  const file = (await service.describeProject('quiet')).files[0]
  await writeFile(file.path, 'before')
  const { version } = await service.read(null, file.id, 'quiet')
  const args = { workspaceIds: ['quiet'], query: 'before', scopeKeys: [initial.scopeKey] }
  const started = await api.searchStart(args)
  paths.set('env-quiet', repo)
  await assert.rejects(api.searchStart(args), { code: 'INVALID_FILE' })
  await assert.rejects(api.searchStart({ ...args, scopeKeys: undefined }), { code: 'INVALID_FILE' })
  await assert.rejects(api.searchNext(started), { code: 'INVALID_FILE', details: { changedWorkspaceIds: ['quiet'] } })
  await assert.rejects(api.searchNext(started), { code: 'CANCELLED' })
  await assert.rejects(service.read(null, file.id, 'quiet'), { code: 'INVALID_FILE' })
  paths.set('env-quiet', inactive)
  const read = ctx.fs.readBytes
  ctx.fs.readBytes = async (...params) => { const bytes = await read(...params); paths.set('env-quiet', repo); return bytes }
  await assert.rejects(service.save('s', file.id, version, 'after', 'quiet'), { code: 'INVALID_FILE' })
  assert.equal(state.guards.length, 0)
  assert.equal(await readFile(file.path, 'utf8'), 'before')
  assert.equal(await metadata(join(repo, 'AGENTS.md')), undefined)
})

test('所有登记工作区按顺序列出，仅探测元数据，包含同名、无会话和失效项', async t => {
  const { service, ctx, registry, state, repo, cwd, homes, inactive } = await projectsFixture(t)
  state.remote = { id: 'remote', cwd }
  await writeFile(join(inactive, 'AGENTS.md'), '本机')
  let reads = 0
  ctx.fs.readBytes = async () => { reads++; throw new Error('no content') }
  const result = await service.listProjects('s')
  assert.deepEqual(result.map(p => p.workspaceId), [...registry.keys()])
  assert.deepEqual(result, await service.listProjects('closed'))
  assert.deepEqual(result, await service.listProjects(null))
  const [quiet, lost, nested, root, home] = result
  assert.equal(quiet.title, nested.title)
  assert.equal(quiet.projectRoot, inactive)
  assert.equal(quiet.projectIssue, null)
  assert.equal(quiet.files.length, 4)
  assert.equal(quiet.files[0].size, 6)
  assert.equal(quiet.files[0].status, 'exists')
  assert.deepEqual(lost, { workspaceId: 'lost', title: '已迁移', path: registry.get('lost').path,
    projectRoot: null, projectIssue: 'unavailable', files: [] })
  assert.equal(nested.projectRoot, repo)
  assert.equal(nested.path, cwd)
  assert.equal(nested.files.length, 8)
  assert.equal(root.files.length, 4)
  assert.equal(home.files.length, 3)
  assert.ok(!home.files.some(f => f.path === join(homes.dshHome, 'AGENTS.md')))
  for (const project of result) {
    for (const file of project.files) {
      assert.equal(file.scope, 'project')
      assert.equal(file.workspaceId, project.workspaceId)
      assert.equal(file.workspaceTitle, project.title)
      assert.equal('text' in file, false)
    }
  }
  assert.equal(reads, 0)
})

test('即使同名、同一物理文件或工作区与会话 ID 相同，也不能混用文件 ID', async t => {
  const { service, state } = await projectsFixture(t)
  const [quiet, , nested, root] = await service.listProjects('s')
  const [global, , sessionFile] = (await service.list('s')).files
  const file = nested.files[0]
  assert.equal(file.path, sessionFile.path)
  assert.equal(file.path, root.files[0].path)
  assert.equal(new Set([file.id, sessionFile.id, root.files[0].id]).size, 3)
  await assert.rejects(service.read('s', file.id), { code: 'INVALID_FILE' })
  await assert.rejects(service.preview('s', file.id, null, 'x', 'root'), { code: 'INVALID_FILE' })
  for (const id of [global.id, sessionFile.id, quiet.files[0].id, root.files[0].id]) {
    await assert.rejects(service.save('s', id, null, 'x', 's'), { code: 'INVALID_FILE' })
  }
  for (const id of ['unknown', '', null, {}]) {
    await assert.rejects(service.read('s', global.id, id), { code: 'INVALID_FILE' })
  }
  assert.equal(state.guards.length, 0)
})

test('登记项目可独立预览；写入不借用已关闭或远程会话，未指定会话使用宿主默认策略', async t => {
  const { service, state, registry } = await projectsFixture(t)
  const [quiet] = await service.listProjects(null)
  const file = quiet.files[0]
  const opened = await service.read('closed', file.id, 'quiet')
  assert.equal(opened.version, null)
  assert.deepEqual(await service.preview(null, file.id, null, '你好', 'quiet'), { before: '', after: '你好', change: 'create', size: 6, format: fileFormat('你好') })
  assert.equal(await metadata(file.path), undefined)
  state.remote = { id: 'far', cwd: '/remote' }
  await assert.rejects(service.save('s', file.id, null, '本地', 'quiet'), { code: 'SESSION_UNAVAILABLE' })
  assert.equal(state.guards.length, 0)
  const saved = await service.save(null, file.id, null, '本地', 'quiet')
  assert.deepEqual(saved, await service.read(null, file.id, 'quiet'))
  registry.get('quiet').title = '改名不影响文件身份'
  await assert.rejects(service.save('closed', file.id, saved.version, '更新规则', 'quiet'), { code: 'SESSION_UNAVAILABLE' })
  const updated = await service.save(null, file.id, saved.version, '更新规则', 'quiet')
  assert.equal(updated.workspaceTitle, registry.get('quiet').title)
  assert.equal(updated.id, file.id)
  await writeFile(file.path, 'external edit')
  await assert.rejects(service.save(null, file.id, updated.version, '覆盖', 'quiet'), { code: 'STALE_VERSION' })
  assert.equal(await readFile(file.path, 'utf8'), 'external edit')
})

test('全局、当前目录和登记项目透传同一个主机会话策略快照，含附加目录和取消信号', async t => {
  const { ctx, service, cwd, homes, inactive } = await projectsFixture(t)
  const global = (await service.list('s')).files[0]
  const local = (await service.list('s')).files.at(-1)
  const other = (await service.describeProject('quiet')).files[0]
  const policy = Object.freeze({ mode: 'workspace-write', workspaceRoot: cwd, sessionId: 's',
    additionalWritableRoots: Object.freeze([homes.dshHome, inactive]) })
  const lookups = [], writes = []
  ctx.sandboxPolicy.resolve = request => { lookups.push(request); return policy }
  const write = ctx.fs.writeBytes
  ctx.fs.writeBytes = async (...args) => { writes.push(args); return write(...args) }
  const { signal } = new AbortController()
  for (const file of [global, local, other]) {
    const { id, workspaceId } = file
    await service.preview('s', id, null, 'one', workspaceId, signal)
    const first = await service.save('s', id, null, 'one', workspaceId, signal)
    await service.save('s', id, first.version, 'one', workspaceId, signal)
    const second = await service.save('s', id, first.version, 'two', workspaceId, signal)
    assert.deepEqual(await service.read('s', id, workspaceId), second)
  }
  assert.equal(writes.length, 6)
  for (const args of writes) { assert.equal(args[3], signal); assert.equal(args[4], policy) }
  assert.deepEqual(lookups, Array(6).fill({ session: { id: 's' } }))
})

test('排队结束才解析权限：主会话收紧为只读时不能按较宽的默认权限写入', async t => {
  const { ctx, service, state, cwd } = await projectsFixture(t)
  const file = (await service.describeProject('quiet')).files[0]
  const entered = Promise.withResolvers(), release = Promise.withResolvers()
  let stored = { revision: 0, rules: [] }, mode = 'danger-full-access'
  const rpc = rpcHandler(createManager({ global: { get: () => stored, set: async next => {
    entered.resolve(); await release.promise; stored = next
  } } }, service))
  const owner = { principal: { kind: 'owner' } }
  ctx.sandboxPolicy.resolve = ({ session } = {}) => ({ mode: session ? mode : 'danger-full-access', workspaceRoot: cwd, sessionId: session?.id })
  const first = rpc('saveRules', { revision: 0, rules: [{ id: 'a', name: 'a', text: 'a', enabled: false }] }, undefined, owner)
  await entered.promise
  const pending = rpc('saveProjectFile', { policySessionId: 's', workspaceId: 'quiet', id: file.id, version: null, text: 'new' }, undefined, owner)
  mode = 'read-only'; release.resolve()
  assert.equal((await first).ok, true)
  assert.equal((await pending).error?.code, 'READ_ONLY')
  assert.equal(state.guards.length, 0)
  assert.equal(await metadata(file.path), undefined)
})

test('无效会话、授权异常与越界均不回退；区分系统拒绝和发布后的核验失败', async t => {
  const { ctx, service, state, cwd } = await fixture(t)
  const [file] = (await service.list('s')).files
  const save = (session = 's') => service.save(session, file.id, null, 'mine')
  await assert.rejects(save('closed'), { code: 'SESSION_UNAVAILABLE' })
  state.remote = { id: 'remote' }
  await assert.rejects(save(), { code: 'SESSION_UNAVAILABLE' })
  state.remote = undefined
  for (const resolve of [() => undefined, () => { throw Error('private') }, () => ({ mode: 'unknown' }),
    () => ({ mode: 'danger-full-access', workspaceRoot: cwd, sessionId: 'other' })]) {
    ctx.sandboxPolicy.resolve = resolve
    await assert.rejects(save(), { code: 'POLICY_UNAVAILABLE' })
  }
  ctx.sandboxPolicy.resolve = ({ session } = {}) => ({ mode: session ? 'workspace-write' : 'read-only', workspaceRoot: cwd, sessionId: session?.id })
  await assert.rejects(save(null), { code: 'READ_ONLY' })
  const write = ctx.fs.writeBytes
  for (const [cause, code] of [['FS_SANDBOX_DENIED', 'OUTSIDE_WORKSPACE'], ['FS_PERMISSION_DENIED', 'FILE_ACCESS_DENIED'], ['EPERM', 'FILE_ACCESS_DENIED']]) {
    ctx.fs.writeBytes = async () => { throw Object.assign(Error('private'), { code: cause }) }
    await assert.rejects(save(), { code })
  }
  assert.equal(state.guards.length, 0)
  ctx.fs.writeBytes = write
  ctx.fs.readBytes = async () => { throw Object.assign(Error('private'), { code: 'EACCES' }) }
  await assert.rejects(save(), { code: 'UNKNOWN_SAVE' })
  assert.equal(await readFile(file.path, 'utf8'), 'mine')
  assert.equal(state.guards.length, 1)
})

test('工作区迁移、失效、路径被重定向或注册撤销时旧 ID 失效', async t => {
  const { service, root, inactive, repo, registry, state } = await projectsFixture(t)
  const [quiet] = await service.listProjects(null)
  const id = quiet.files[0].id
  const entry = registry.get('quiet')
  const denied = () => assert.rejects(service.save('s', id, null, 'x', 'quiet'), { code: 'INVALID_FILE' })
  entry.path = repo
  await denied()
  entry.path = inactive
  const moved = join(root, 'moved')
  assert.equal(inactive, join(root, 'inactive'))
  assert.equal(dirname(resolve(moved)), root)
  await rename(inactive, moved)
  await denied()
  await symlink(moved, inactive, process.platform === 'win32' ? 'junction' : 'dir')
  await denied()
  assert.equal((await service.listProjects(null))[0].projectIssue, 'unavailable')
  registry.delete('quiet')
  await denied()
  assert.equal(state.guards.length, 0)
})

test('读写中途撤销登记不能继续发布或回传内容', async t => {
  const { service, registry, ctx, state } = await projectsFixture(t)
  const [quiet] = await service.listProjects(null)
  const file = quiet.files[0]
  const saved = await service.save(null, file.id, null, '原文', 'quiet')
  const read = ctx.fs.readBytes
  const entry = registry.get('quiet')
  ctx.fs.readBytes = async (...args) => {
    const bytes = await read(...args)
    registry.delete('quiet')
    return bytes
  }
  await assert.rejects(service.read(null, file.id, 'quiet'), { code: 'INVALID_FILE' })
  registry.set('quiet', entry)
  await assert.rejects(service.save(null, file.id, saved.version, '新文', 'quiet'), { code: 'INVALID_FILE' })
  assert.equal(state.guards.length, 1)
  assert.equal(await readFile(file.path, 'utf8'), '原文')
})

test('项目枚举并发有界且支持中途取消', async t => {
  const { service, registry, ctx, root } = await projectsFixture(t)
  for (let i = 0; i < 12; i++) {
    const id = String(i)
    registry.set(id, { id, path: join(root, id), title: id })
  }
  let active = 0
  let peak = 0
  ctx.fs.lstat = async path => {
    peak = Math.max(peak, ++active)
    try { return await metadata(path) } finally { active-- }
  }
  const projects = await service.listProjects(null)
  assert.equal(projects.length, registry.size)
  assert.ok(peak > 1 && peak <= 4)
  const cancel = new AbortController()
  ctx.fs.lstat = async path => {
    cancel.abort()
    return metadata(path)
  }
  await assert.rejects(service.listProjects(null, cancel.signal), { name: 'AbortError' })
  await assert.rejects(service.listProjects(null, cancel.signal), { name: 'AbortError' })
})

test('03/05 创建空文件是变更，重复保存与等价换行不写磁盘', async t => {
  const { service, state } = await fixture(t)
  const [{ id }] = (await service.list(null)).files
  assert.equal((await service.preview(null, id, null, '')).change, 'create')
  const blank = await service.save(null, id, null, '')
  assert.equal((await service.preview(null, id, blank.version, '')).change, 'unchanged')
  assert.deepEqual(await service.save(null, id, blank.version, ''), blank)
  const next = await service.save(null, id, blank.version, 'a\nb')
  assert.deepEqual(await service.save(null, id, next.version, 'a\r\nb'), next)
  assert.equal(state.guards.length, 2)
})

test('06 读取中途取消会终止保存，写入前检查 signal', async t => {
  const { service, ctx, state } = await fixture(t)
  const file = (await service.list('s')).files[2]
  const saved = await service.save('s', file.id, null, 'old')
  const ac = new AbortController()
  ctx.fs.readBytes = async (_, signal) => { assert.equal(signal, ac.signal); ac.abort(); return Buffer.from('old') }
  await assert.rejects(service.save('s', file.id, saved.version, 'new', undefined, ac.signal), { code: 'CANCELLED' })
  assert.equal(state.guards.length, 1)
  assert.equal(await readFile(file.path, 'utf8'), 'old')
})

test('26–30 检索使用已登记项目的真实候选、保留原始字节预算并拒绝变大的文件', async t => {
  const { service, repo, ctx } = await projectsFixture(t)
  const path = join(repo, 'AGENTS.md')
  const text = '\uFEFFa\r\n🔎Test'
  await writeFile(path, text)
  let reads = 0
  ctx.fs.readBytes = async (target, signal, budget) => {
    assert.equal(target.displayPath, path); assert.equal(budget, Buffer.byteLength(text)); reads++
    assert.equal(signal.aborted, false); return readFile(path)
  }
  const api = searchEndpoints(service)
  const workspaceIds = ['root', 's']
  const index = service.indexProjects()
  const scopeKeys = workspaceIds.map(id => index.find(row => row.workspaceId === id).scopeKey)
  const page = await api.searchNext(await api.searchStart({ workspaceIds, scopeKeys, query: 'test' }))
  assert.equal(page.done, true); assert.equal(page.hits.length, 1); assert.equal(page.stats.duplicates, 1)
  const hit = page.hits[0]
  assert.equal(hit.line, 2); assert.equal(hit.column, 3); assert.equal(hit.workspaceId, 'root')
  await writeFile(path, text + 'x')
  await assert.rejects(service.read(null, hit.id, hit.workspaceId, undefined, Buffer.byteLength(text)), { code: 'STALE_VERSION' })
  assert.equal(reads, 1)
})

test('保存后逐字节复核：混合换行的空行和首位 U+FEFF 正文不会丢失', async t => {
  const { service } = await fixture(t)
  const { id, path } = (await service.list('s')).files[2]
  for (const [original, text] of [['A\rB\nC', 'A\n\nC'], ['a\rb\nc\nd', '\n\n\n'],
    ['a\nb\rc', 'a\n\n\n'], ['a', '\uFEFFx'], ['\uFEFFa', '\uFEFF\uFEFFx']]) {
    await writeFile(path, original)
    const { version } = await service.read('s', id)
    const preview = await service.preview('s', id, version, text)
    const result = await service.save('s', id, version, text)
    assert.deepEqual(result, await service.read('s', id))
    assert.equal(result.text, text)
    assert.equal(preview.size, (await readFile(path)).length)
    assert.equal(preview.after, text)
  }
})

test('回执版本采样前后发生外部替换，不能把外部版本和草稿拼成已保存结果', async t => {
  const { service, ctx, state } = await fixture(t)
  const { id, path } = (await service.list('s')).files[2]
  const write = ctx.fs.writeBytes
  for (const beforeReceipt of [true, false]) {
    const { version } = await service.read('s', id)
    ctx.fs.writeBytes = async (...args) => {
      const result = await write(...args)
      await writeFile(path, 'external\r\n')
      return beforeReceipt ? { ...result, version: (await metadata(path)).version } : result
    }
    await assert.rejects(service.save('s', id, version, 'mine'), { code: 'STALE_VERSION' })
    assert.equal(await readFile(path, 'utf8'), 'external\r\n')
  }
  assert.equal(state.guards.length, 2)
})
