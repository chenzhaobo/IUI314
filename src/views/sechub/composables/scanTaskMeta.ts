/** 安全扫描任务共享元数据：面板与编辑弹窗共用，避免测试类型/状态映射各写一份 */

export const SCAN_TEST_TYPE_OPTIONS = [
  { value: 'openapi', label: 'OpenAPI测试' },
  { value: 'script', label: 'Python脚本' },
]

/** 表单测试已迁移到「表单测试 → 自动化回归」独立运行，不再走扫描任务。 */
export const FORM_SCOPE_TEST_TYPES: string[] = []

export const SCAN_RUN_STATUS: Record<string, { label: string, color: string }> = {
  pending: { label: '待执行', color: 'gray' },
  running: { label: '运行中', color: 'blue' },
  success: { label: 'PASS', color: 'green' },
  failed: { label: 'FAIL', color: 'red' },
  partial: { label: '部分通过', color: 'orange' },
  cancelled: { label: '已取消', color: 'gray' },
}

export const SCAN_ACTIVE_STATUSES = ['pending', 'running']

export function scanRunStatus(status?: string | null) {
  return SCAN_RUN_STATUS[status || ''] ?? { label: status || '--', color: 'gray' }
}

/** 库里存 JSON 字符串，展示成「权限 + XSS」这种可读形式；脏数据原样展示 */
export function testTypesText(raw?: string | null): string {
  if (!raw)
    return '--'
  try {
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr) || !arr.length)
      return '--'
    return arr.map((v: string) => SCAN_TEST_TYPE_OPTIONS.find(o => o.value === v)?.label || v).join(' + ')
  }
  catch {
    return raw
  }
}
