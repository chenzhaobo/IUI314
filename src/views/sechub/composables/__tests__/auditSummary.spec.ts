/* eslint-disable test/no-import-node-test -- 仓库无 vitest 配置，单测只用 Node 内置 test runner */
import assert from 'node:assert/strict'
import test from 'node:test'
import { splitSummaryParagraphs } from '../auditSummary.ts'

test('empty summary yields no paragraphs', () => {
  assert.deepEqual(splitSummaryParagraphs(null), [])
  assert.deepEqual(splitSummaryParagraphs('   '), [])
})

test('blank-line separated blocks become paragraphs', () => {
  const md = '第一段结论。\n\n第二段证据。\n\n第三段建议。'
  assert.deepEqual(splitSummaryParagraphs(md), ['第一段结论。', '第二段证据。', '第三段建议。'])
})

test('single blob with numbered markers splits conservatively', () => {
  const blob = '1. 覆盖完整。\n2. 存在跨组织泄露。\n3. 建议补组织过滤。'
  assert.deepEqual(splitSummaryParagraphs(blob), ['1. 覆盖完整。', '2. 存在跨组织泄露。', '3. 建议补组织过滤。'])
})

test('plain single paragraph stays intact', () => {
  assert.deepEqual(splitSummaryParagraphs('只有一句话结论'), ['只有一句话结论'])
})
