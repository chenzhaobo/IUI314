/* eslint-disable test/no-import-node-test -- 仓库无 vitest 配置，单测只用 Node 内置 test runner */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { advancedHasKey, buildSuiteScope, parseSuiteScope } from '../suiteScope'

test('parseSuiteScope 解析维度并剔除生成键', () => {
  const parsed = parseSuiteScope(JSON.stringify({
    suite_scope: { dimension: 'project_group', values: ['PM013', ' PM014 ', 'PM013'] },
    case_pool: { mode: 'pool', product_domains: ['集团财务'] },
    form_ids: ['gl_voucher'],
    api_anon_limit: 10,
  }))
  assert.equal(parsed.dimension, 'project_group')
  assert.deepEqual(parsed.values, ['PM013', 'PM014'])
  assert.equal(parsed.advancedText, '{\n  "api_anon_limit": 10\n}')
  assert.equal(parsed.legacyRaw, '')
})

test('parseSuiteScope 旧版 JSON 完整保留', () => {
  const raw = JSON.stringify({ case_pool: { mode: 'pool', product_domains: ['集团财务'] }, form_ids: ['a'] })
  const parsed = parseSuiteScope(raw)
  assert.equal(parsed.dimension, '')
  assert.deepEqual(parsed.values, [])
  assert.equal(parsed.advancedText, JSON.stringify(JSON.parse(raw), null, 2))
  assert.equal(parsed.legacyRaw, '')
})

test('parseSuiteScope 非 JSON 旧版原样保留', () => {
  assert.deepEqual(parseSuiteScope('gl_voucher, ar_invoice'), {
    dimension: '',
    values: [],
    advancedText: '',
    legacyRaw: 'gl_voucher, ar_invoice',
  })
  assert.deepEqual(parseSuiteScope(''), { dimension: '', values: [], advancedText: '', legacyRaw: '' })
})

test('buildSuiteScope 选维度时写入 suite_scope 并剔除 case_pool/form_ids', () => {
  const result = buildSuiteScope({
    dimension: 'app',
    values: ['gl', 'gl', ' '],
    advancedText: '{"api_anon_limit":10,"case_pool":{"mode":"pool"},"form_ids":["old"]}',
    legacyRaw: '',
  })
  assert.equal(result.error, null)
  const value = JSON.parse(result.value || 'null')
  assert.deepEqual(value.suite_scope, { dimension: 'app', values: ['gl'] })
  assert.equal(value.api_anon_limit, 10)
  assert.equal(value.case_pool, undefined)
  assert.equal(value.form_ids, undefined)
})

test('buildSuiteScope 空多选/非法高级参数报错', () => {
  assert.equal(buildSuiteScope({ dimension: 'app', values: [], advancedText: '', legacyRaw: '' }).error, '请至少选择一个范围值')
  assert.equal(buildSuiteScope({ dimension: 'app', values: ['gl'], advancedText: '{bad', legacyRaw: '' }).error, '高级参数不是合法 JSON')
  assert.equal(buildSuiteScope({ dimension: 'app', values: ['gl'], advancedText: '[1,2]', legacyRaw: '' }).error, '高级参数必须是 JSON 对象')
})

test('buildSuiteScope 不选维度：旧版原样返回，否则返回高级参数', () => {
  assert.deepEqual(buildSuiteScope({ dimension: '', values: [], advancedText: '', legacyRaw: 'gl_voucher,ar' }), {
    value: 'gl_voucher,ar',
    error: null,
  })
  const legacyJson = '{"case_pool":{"mode":"pool","product_domains":["集团财务"]}}'
  assert.equal(buildSuiteScope({ dimension: '', values: [], advancedText: legacyJson, legacyRaw: '' }).value, legacyJson)
  assert.equal(buildSuiteScope({ dimension: '', values: [], advancedText: '', legacyRaw: '' }).value, null)
})

test('advancedHasKey 识别 case_pool/form_ids', () => {
  assert.equal(advancedHasKey('{"case_pool":{"mode":"pool"}}', 'case_pool'), true)
  assert.equal(advancedHasKey('{"form_ids":["a"]}', 'form_ids'), true)
  assert.equal(advancedHasKey('{"api_anon_limit":10}', 'case_pool'), false)
  assert.equal(advancedHasKey('{bad', 'case_pool'), false)
})
