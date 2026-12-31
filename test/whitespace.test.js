import { test } from 'node:test'
import assert from 'node:assert/strict'
import { differenceBlocks, lacksFinalNewline, whitespaceLabels, whitespaceText } from '../ui/whitespace.js'

const lines = (name, count) => Array.from({ length: count }, (_, i) => `${name}${i}\n`).join('')
const version = (blocks, skip) => blocks.filter(block => block.kind !== skip).map(block => block.text).join('')

test('首尾及两个改动之间折叠未变段，各保留三行；展开可无损还原两个版本', () => {
  const text = word => lines('前', 10) + `${word}1\n` + lines('中', 15) + `${word}2\n` + lines('后', 7) + '末行'
  const before = text('旧'), after = text('新')
  const blocks = differenceBlocks(before, after)
  assert.deepEqual(blocks.filter(b => b.folded).map(b => b.folded), [7, 9, 5])
  assert.ok(blocks.every(b => !b.folded || b.kind === 'context'))
  assert.deepEqual(blocks.filter(b => b.kind === 'context' && !b.folded).map(b => b.text), [
    '前7\n前8\n前9\n', '中0\n中1\n中2\n', '中12\n中13\n中14\n', '后0\n后1\n后2\n',
  ])
  assert.equal(version(blocks, 'add'), before)
  assert.equal(version(blocks, 'del'), after)
})

test('短上下文、整段新增和删除不折叠；相同文本不生成差异', () => {
  assert.deepEqual(differenceBlocks('一样', '一样'), [])
  const text = word => `${word}\n${lines('短', 7)}${word}\n`
  assert.ok(differenceBlocks(text('前'), text('后')).every(b => !b.folded))
  const added = lines('新', 300)
  assert.deepEqual(differenceBlocks('', added), [{ kind: 'add', text: added }])
  assert.deepEqual(differenceBlocks(added, ''), [{ kind: 'del', text: added }])
})

test('只标出制表符与行尾空格，保留缩进、正文、CRLF、空行和原始文本', () => {
  const input = '  a b\t c  \t \r\n\n\t \t\n<em> · ⇥</em>\r尾  '
  assert.equal(whitespaceText(input, true), '  a b⇥ c··⇥·\r\n\n⇥·⇥\n<em> · ⇥</em>\r尾··')
  assert.equal(whitespaceText(input, false), input)
  assert.equal(whitespaceText(' '.repeat(100000) + '正文', true), ' '.repeat(100000) + '正文')
})

test('末尾有无换行、纯空行和空文本可区分，差异中不丢失任一换行符', () => {
  for (const text of ['', '\n', '\r\n', 'a\n\n', 'a\r']) assert.equal(lacksFinalNewline(text), false)
  for (const text of [' ', '\t', 'a', 'a\n ']) assert.equal(lacksFinalNewline(text), true)
  for (const [before, after] of [['a', 'a\n'], ['a\n\n', 'a\n'], ['', '\n'], ['a \r\n', 'a\r\n']]) {
    const blocks = differenceBlocks(before, after)
    assert.equal(version(blocks, 'add'), before)
    assert.equal(version(blocks, 'del'), after)
  }
})

test('上万行相同内容只占少量块；密集空行、超长全文和过多改动降级为全文预览', () => {
  const many = 'abc\t \n'.repeat(12000)
  const blocks = differenceBlocks(many + '旧', many + '新')
  assert.equal(blocks.length, 4)
  assert.equal(blocks[0].folded, 11997)
  assert.equal(whitespaceText(blocks[0].text, true), 'abc⇥·\n'.repeat(11997))
  assert.equal(differenceBlocks('\n'.repeat(40000), 'x'), null)
  assert.equal(differenceBlocks('', 'x'.repeat(300001)), null)
  assert.equal(differenceBlocks('a\n'.repeat(600), 'b\n'.repeat(600)), null)
})

test('按实际换行次数保护密集文本，CRLF 只计一次；超长相同文本仍无差异', () => {
  for (const sep of ['\n', '\r', '\r\n']) {
    const limit = sep.repeat(30000)
    assert.ok(differenceBlocks(limit + 'a', limit + 'b'))
    assert.equal(differenceBlocks(limit + sep + 'a', limit + 'b'), null)
    assert.equal(differenceBlocks(limit, limit + sep), null)
  }
  const mixed = '\r\r\n\n'.repeat(10000)
  assert.equal(differenceBlocks(mixed + '\r', mixed), null)
  const text = 'x'.repeat(1048576)
  assert.deepEqual(differenceBlocks(text, text), [])
  assert.equal(differenceBlocks(text, text + 'x'), null)
})

test('超长规则仅在实际增删块过大时改用分页，普通文件和可折叠上下文保留逐行对比', () => {
  const long = 'x'.repeat(100000)
  assert.equal(differenceBlocks(long, '', 8192), null)
  assert.equal(differenceBlocks('', long, 8192), null)
  assert.deepEqual(differenceBlocks(long, ''), [{ kind: 'del', text: long }])
  assert.ok(differenceBlocks('x'.repeat(8192), 'y', 8192))
  const repeated = 'unchanged\n'.repeat(5000)
  const blocks = differenceBlocks(repeated + 'a', repeated + 'b', 8192)
  assert.equal(blocks[0].folded, 4997)
  assert.equal(version(blocks, 'add'), repeated + 'a')
  assert.equal(version(blocks, 'del'), repeated + 'b')
})

test('对比控件均有中英文文案，变量一致', () => {
  for (const [zh, en] of Object.values(whitespaceLabels)) {
    assert.ok(zh && en)
    assert.deepEqual(zh.match(/\{\w+\}/g), en.match(/\{\w+\}/g))
  }
})
