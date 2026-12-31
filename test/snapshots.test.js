import test from 'node:test'
import assert from 'node:assert/strict'
import { fileFormat, matchesStoredFile, MAX_FILE_BYTES, storedText } from '../lib/format.js'
import { createDrafts, openEntry, readComparison, reloadComparison } from '../ui/drafts.js'
import { fileDoc, rulesDoc } from '../ui/model.js'
import { checkedListing, validFileSnapshot } from '../ui/snapshots.js'

const global = { id: 'g', scope: 'global', name: 'AGENTS.md', path: '/global/AGENTS.md', directory: '/global', status: 'missing' }
const project = { ...global, id: 'p', scope: 'project', path: '/repo/AGENTS.md', directory: '/repo' }
const rule = { id: 'one', name: 'One', enabled: false, text: '正文' }
const local = { revision: 3, rules: [rule], cwd: '/repo', projectRoot: '/repo', projectIssue: null,
  currentWorkspaceId: 'workspace', files: [global, project], suggestion: null }

function snapshot(raw, version = 'v1') {
  return { ...project, status: 'exists', version, text: raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'),
    size: Buffer.byteLength(raw), format: fileFormat(raw) }
}

test('刷新只采用完整的面板数据，不接收探测状态、旧版本、同版本变更或混入的登记文件', () => {
  const previous = structuredClone(local)
  assert.deepEqual(checkedListing({ ...local, projectOrder: 9, workspaces: [{}], recent: {}, registryError: true }, previous), local)
  for (const patch of [{ revision: 2 }, { revision: 3, rules: [] }, { revision: 4, rules: [rule, rule] },
    { revision: 4, rules: [{ ...rule, name: ' Two ' }] }, { currentWorkspaceId: '' }, { projectRoot: null }, { cwd: 'x\0' },
    { projectIssue: 'remote' }, { suggestion: undefined }, { suggestion: { token: 't', kind: 'file', fileId: null } },
    ...[null, [], [project], [global], [global, project, project], [global, project, { ...project, id: 'duplicate-path' }],
      [global, { ...project, workspaceId: 'w' }], [global, { ...project, status: 'exists' }]].map(files => ({ files }))]) {
    assert.throws(() => checkedListing({ ...local, ...patch }, previous), { code: 'SNAPSHOT_INVALID' })
  }
  assert.deepEqual(previous, local)
  const newer = { ...local, revision: 4, rules: [], suggestion: { token: 't', kind: 'rules', fileId: null } }
  assert.deepEqual(checkedListing(newer, previous), newer)
  for (const projectIssue of ['no-session', 'remote', 'unavailable']) {
    const offline = { ...local, cwd: null, projectRoot: null, projectIssue, currentWorkspaceId: undefined, files: [global] }
    assert.deepEqual(checkedListing(offline), offline)
    assert.throws(() => checkedListing({ ...offline, files: local.files }), { code: 'SNAPSHOT_INVALID' })
  }
})

test('缺失、空文件和仅含 BOM 的文件不能混淆；不完整或超限的数据不能作为基准', () => {
  const missing = { ...global, text: '', format: fileFormat(''), version: null }
  for (const value of [missing, snapshot(''), snapshot('\uFEFF'), snapshot('\uFEFF\uFEFF正文'), snapshot('x'.repeat(MAX_FILE_BYTES))]) {
    assert.ok(validFileSnapshot(value))
  }
  for (const patch of [{ version: '' }, { size: 0 }, { format: undefined }, { format: fileFormat('\uFEFF') },
    { format: fileFormat('x\r') }, { text: 'not empty' }]) assert.equal(validFileSnapshot({ ...missing, ...patch }), false)
  for (const bad of [snapshot('x'.repeat(MAX_FILE_BYTES + 1)), snapshot('a\0b'), snapshot('\ud800'),
    ...[{ size: 2 }, { status: 'unavailable' }, { version: null }, { version: 'v\0' }, { text: 'a\rb' },
      { workspaceTitle: {} }].map(patch => ({ ...snapshot('a\nb'), ...patch }))]) assert.equal(validFileSnapshot(bad), false)
})

test('原始换行映射必须按位置匹配，不能有缺位、非法字符、高位填充或多余分组', () => {
  const input = snapshot('a\r\nb\nc\rd\n')
  const different = snapshot('a\r\nb\rc\nd\n')
  assert.equal(input.text, different.text)
  assert.equal(input.size, different.size)
  assert.ok(validFileSnapshot(different))
  assert.equal(matchesStoredFile(input, input.text, different), false)
  const { mixed } = input.format
  for (const bad of ['', false, mixed[0], mixed + 'A', mixed[0] + 'F', mixed[0] + '?', 'A' + mixed[1], undefined]) {
    const value = { ...input, format: { ...input.format, mixed: bad } }
    assert.equal(matchesStoredFile(input, input.text, value), false)
    if (bad !== undefined) assert.equal(validFileSnapshot(value), false)
  }
})

test('实际还原的字节与预览、回执和重新读取的核验结果一致，包括空行相邻和映射扩缩', () => {
  let cases = 0
  const endings = ['\n', '\r', '\r\n']
  for (const prefix of ['', '\uFEFF']) for (const a of endings) for (const b of endings) for (const c of endings) {
    const file = snapshot(prefix + 'a' + a + 'b' + b + 'c' + c + 'd' + b)
    assert.ok(validFileSnapshot(file))
    for (const text of ['', '☀', '\n\n', '\uFEFF🌳\n', 'a\nb\nc\nd\ne\nf\ng\n', file.text]) {
      const read = snapshot(storedText(file.format, text), 'v2')
      assert.equal(read.text, text)
      assert.ok(matchesStoredFile(file, text, read))
      assert.ok(validFileSnapshot(read))
      cases++
    }
  }
  assert.equal(cases, 324)
})

test('同版本同字节数但分隔符不同，拒绝替换草稿基准及手动合并；版本前进后允许重新读取', async () => {
  const base = snapshot('a\r\nb\nc\r'), other = snapshot('a\r\nb\rc\n')
  const doc = { ...fileDoc(base, 's'), text: 'mine' }, shelf = createDrafts()
  shelf.track(doc); shelf.pause(doc, base, { choices: [{ text: 'manual' }] })
  const read = async () => other
  await assert.rejects(openEntry(shelf, project, 's', read), { code: 'SNAPSHOT_INVALID' })
  await assert.rejects(readComparison(doc, 's', read), { code: 'SNAPSHOT_INVALID' })
  await assert.rejects(reloadComparison(doc, base, 's', read, true), { code: 'SNAPSHOT_INVALID' })
  assert.equal(shelf.last(), doc)
  assert.equal(shelf.paused(doc).state.choices[0].text, 'manual')
  const updated = { ...other, version: 'v2' }
  assert.deepEqual(await readComparison(doc, 's', async () => updated), updated)
  assert.equal(shelf.issue(doc, updated), 'mergeAdvanced')
})

test('规则对比不接受旧版本或同版本的停用正文、名称和顺序变化', async () => {
  const second = { ...rule, id: 'two' }, doc = rulesDoc({ revision: 3, rules: [rule, second] })
  await assert.rejects(readComparison(doc, 's', async () => ({ ...local, revision: 2 })), { code: 'STORAGE_FAILED' })
  for (const rules of [[second, rule], [rule, { ...second, name: 'Two' }], [{ ...rule, text: '改' }, second]]) {
    await assert.rejects(readComparison(doc, 's', async () => ({ ...local, rules })), { code: 'SNAPSHOT_INVALID' })
  }
})
