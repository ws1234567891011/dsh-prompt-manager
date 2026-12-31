import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PAGE_SIZE, pageBlank, pageText, reviewKey, textPages } from '../ui/paging.js'
import { differenceBlocks, lacksFinalNewline, whitespaceText } from '../ui/whitespace.js'
import { reuseChange, reusePages } from '../ui/reuse.js'
import { planMerge } from '../ui/merge.js'
import { fileDoc, payload } from '../ui/model.js'

function checkPages(text) {
  const pages = textPages(text)
  assert.ok(pages.length >= 1)
  assert.ok(pages.every(page => page.text.length <= 8192 && page.text.isWellFormed()))
  for (const [index, page] of pages.entries()) {
    if (index) assert.ok(!pages[index - 1].text.endsWith('\r') || !page.text.startsWith('\n'))
    assert.equal(page.continued, index > 0 && pages[index - 1].continues)
    assert.equal(page.continues, index < pages.length - 1 && lacksFinalNewline(page.text))
    assert.equal(page.noNewline, index === pages.length - 1 && lacksFinalNewline(text))
    assert.equal(pageText(page, false), page.text)
    assert.equal(pageText(page, true).length, page.text.length)
  }
  assert.equal(pages.map(page => pageText(page, true)).join(''), whitespaceText(text, true))
  assert.equal(pages.map(page => pageText(page, false)).join(''), text)
  assert.deepEqual(reusePages(text), pages.map(page => page.text))
  return pages
}

test('纯空白页显示实际换行、空格及制表符个数，长行中间页两端均标记续行', () => {
  assert.deepEqual(pageBlank(' \t\r\n\r \n\n'), { breaks: 4, spaces: 3 })
  for (const text of ['', 'x ', '\u00a0', '\n💡']) assert.equal(pageBlank(text), null)
  const blank = checkPages('\n'.repeat(2 * PAGE_SIZE))
  assert.deepEqual(pageBlank(blank[0].text), { breaks: PAGE_SIZE, spaces: 0 })
  assert.ok(blank.every(p => !p.continues && !p.continued && !p.noNewline))
  const line = checkPages('x'.repeat(PAGE_SIZE) + ' '.repeat(PAGE_SIZE) + '尾')
  assert.deepEqual(pageBlank(line[1].text), { breaks: 0, spaces: PAGE_SIZE })
  assert.deepEqual(line.map(p => [p.continued, p.continues, p.noNewline]),
    [[false, true, false], [true, true, false], [true, false, true]])
})

test('1 MiB 纯空行与超长单行按 UTF-16 分页，不为每行生成片段，末页才标记无换行', () => {
  assert.equal(PAGE_SIZE, 8192)
  for (const unit of ['\n', '\r', '\r\n', 'x']) {
    const text = unit.repeat(1024 * 1024 / unit.length)
    assert.equal(differenceBlocks('旧', text), null)
    assert.equal(checkPages(text).length, 128)
  }
  for (const text of ['', '行\r', '行\n', '行\r\n', '行', '🤗'.repeat(4096)]) assert.equal(checkPages(text).length, 1)
})

test('混合换行和中文、表情在页界无损往返，不拆代理对或 CRLF，优先按完整行切分', () => {
  const prefix = '汉'.repeat(8191)
  for (const boundary of ['🚀', '\r\n']) {
    const pages = checkPages(prefix + boundary + '正文\t \r\n\n💡\r末尾')
    assert.equal(pages[0].text, prefix)
    assert.ok(pages[1].text.startsWith(boundary))
  }
  for (const newline of ['\n', '\r', '\r\n']) {
    const line = '前'.repeat(5000) + newline
    assert.equal(checkPages(line + '后'.repeat(4000))[0].text, line)
    assert.equal(checkPages(line.padEnd(8191, '后') + '\r\n')[0].text, line)
  }
  checkPages('行\t  \r\n\r   🙂\n中文😀\t '.repeat(6000))
})

test('常见组合字符、连字、地区旗帜和家庭表情在页界保留完整字形', () => {
  for (const cluster of ['e\u0301', '👩‍💻', '👨‍👩‍👧‍👦', '✍🏽', '🇨🇳', '7️⃣', 'क्‍ष', '각']) {
    for (let split = 1; split < cluster.length; split++) {
      const prefix = '汉'.repeat(PAGE_SIZE - split)
      const pages = checkPages(prefix + cluster + '末行')
      assert.equal(pages[0].text, prefix, `${cluster} at ${split}`)
      assert.equal(pages[1].text, cluster + '末行')
    }
  }
})

test('超过一整页的单个字素仍有界前进，不让连接符、变体选择符或肤色修饰符独占中间页', () => {
  for (const text of ['👩\u200d'.repeat(5461) + '💻', 'A' + '\u0301'.repeat(6 * PAGE_SIZE),
    '❤\uFE0F\u200d'.repeat(5461) + '🔥', '👩🏾\u200d'.repeat(5461) + '💻']) {
    const pages = checkPages(text)
    assert.ok(pages.length <= Math.ceil(text.length / PAGE_SIZE) + 1)
    assert.ok(pages.slice(0, -1).every(page => page.text.length >= PAGE_SIZE - 5))
    assert.ok(!pages.some(page => /^[\u200d\uFE0F\p{Emoji_Modifier}]/u.test(page.text)))
  }
})

test('空白标记以整行而非当前页为准，跨多页的缩进与行尾空格分开判断', () => {
  const indent = ' '.repeat(1024 * 1024)
  const pages = checkPages(indent + '\t正文')
  assert.equal(pageText(pages[0], true), ' '.repeat(8192))
  assert.equal(pageText(pages.at(-1), true), '⇥正文')
  const run = ' \t'.repeat(8192 * 3)
  for (const ending of ['\r', '\n', '\r\n', '']) {
    const tail = checkPages('文' + run + ending)
    assert.equal(pageText(tail[2], true), '⇥·'.repeat(4096))
  }
  checkPages('A  \r\n\t' + run + '正文\t ' + run + '\r\n' + run + '换行后正文')
})

test('同一目标和版本的重绘保持分页身份，换目标、会话、修订或比较版本则重置，不把正文用作键', () => {
  const doc = fileDoc({ id: 'id', scope: 'project', path: '/repo/AGENTS.md', version: 'v1', text: '私密' }, 's1')
  const key = reviewKey(doc)
  assert.equal(reviewKey(structuredClone(doc)), key)
  assert.ok(!key.includes(doc.text))
  for (const patch of [{ id: 'another' }, { path: '/new' }, { workspaceId: 'w' }, { version: 'v2' }]) {
    assert.notEqual(reviewKey({ ...doc, file: { ...doc.file, ...patch } }), key)
  }
  assert.notEqual(reviewKey({ ...doc, sessionId: 's2' }), key)
  assert.notEqual(reviewKey(doc, { version: null }), key)
  assert.notEqual(reviewKey(doc, { version: 'v2' }), reviewKey(doc, { version: 'v3' }))
  const rules = { kind: 'rules', revision: 11, selected: 'a' }
  for (const patch of [{ revision: 12 }, { selected: 'b' }]) assert.notEqual(reviewKey(rules), reviewKey({ ...rules, ...patch }))
  assert.notEqual(reviewKey(rules, { revision: 12 }), reviewKey(rules, { revision: 13 }))
})

test('分页和空白标记只作用于显示，复用、冲突选择、手动合并和提交仍使用未经标记的全文', () => {
  const text = '原稿\t  \n'.repeat(52000) + '末行🙂  '
  const file = { id: 'id', scope: 'project', path: '/a', version: '1', status: 'exists', text: 'base' }
  const draft = { ...fileDoc(file, 's'), text }
  const latest = { ...file, version: '2', text: '最新\r\n' + text }
  const plan = planMerge(draft, latest)
  assert.equal(plan.conflicts[0].field, 'mergeWhole')
  const preview = textPages(draft.text)
  assert.ok(preview.length > 1)
  assert.notEqual(pageText(preview[0], true), preview[0].text)
  for (const [choice, expected] of [['draft', text], ['latest', latest.text], [{ text: text + '\n新行' }, text + '\n新行']]) {
    assert.equal(payload(plan.resolve([choice])).text, expected)
  }
  const source = { ...latest, path: '/b', id: 'source' }
  assert.equal(payload(reuseChange(draft, source, 'replace', true).after).text, latest.text)
  assert.equal(payload(draft).text, text)
})
