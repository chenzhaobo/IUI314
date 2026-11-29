/* eslint-disable test/no-import-node-test -- 仓库无 vitest 配置，单测只用 Node 内置 test runner */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { mergeTaskScope, parseScopeRest, parseTaskScope, stringifyScopeRest } from '../taskScope'

test('parseTaskScope 解析 JSON 对象并保留高级参数', () => {
  const parsed = parseTaskScope('{"form_ids":["gl_voucher","gl_voucher"," "],"api_anon_limit":10}')
  assert.deepEqual(parsed.formIds, ['gl_voucher'])
  assert.deepEqual(parsed.rest, { api_anon_limit: 10 })
})

test('parseTaskScope 兼容 JSON 数组、逗号旧格式与空值', () => {
  assert.deepEqual(parseTaskScope('["a","b","a"]'), { formIds: ['a', 'b'], rest: {} })
  assert.deepEqual(parseTaskScope('a, b\nc'), { formIds: ['a', 'b', 'c'], rest: {} })
  assert.deepEqual(parseTaskScope(''), { formIds: [], rest: {} })
  assert.deepEqual(parseTaskScope('null'), { formIds: [], rest: {} })
})

test('mergeTaskScope 去掉空值、无参数时返回 null', () => {
  assert.equal(mergeTaskScope([], {}), null)
  assert.equal(mergeTaskScope([' '], {}), null)
  assert.equal(mergeTaskScope(['a', 'a'], {}), '{"form_ids":["a"]}')
  assert.equal(mergeTaskScope(['a'], { api_anon_limit: 10 }), '{"api_anon_limit":10,"form_ids":["a"]}')
})

test('高级参数只接受 JSON 对象，并剔除 form_ids', () => {
  assert.deepEqual(parseScopeRest(''), {})
  assert.deepEqual(parseScopeRest('{"form_ids":["x"],"form_concurrency":2}'), { form_concurrency: 2 })
  assert.throws(() => parseScopeRest('[1,2]'), /JSON 对象/)
  assert.throws(() => parseScopeRest('not-json'))
})

test('stringifyScopeRest 空对象返回空串', () => {
  assert.equal(stringifyScopeRest({}), '')
  assert.equal(stringifyScopeRest({ a: 1 }), '{\n  "a": 1\n}')
})