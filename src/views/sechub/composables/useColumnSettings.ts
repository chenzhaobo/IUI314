import type { TableColumnData } from '@arco-design/web-vue'
import { computed, ref, watch } from 'vue'

export type KeyedColumn = TableColumnData & { key: string }

interface ColumnConfig {
  keys: string[]
  hidden: string[]
}

/** 列表字段管理：显示/隐藏 + 顺序，按 storageKey 持久化。 */
export function useColumnSettings(storageKey: string, allColumns: () => KeyedColumn[]) {
  const columns = computed(allColumns)
  const currentKeys = () => columns.value.map(column => column.key)

  function load(): ColumnConfig {
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ColumnConfig>
        const valid = currentKeys()
        const ordered = (parsed.keys || []).filter(key => valid.includes(key))
        const missing = valid.filter(key => !ordered.includes(key))
        return {
          keys: [...ordered, ...missing],
          hidden: (parsed.hidden || []).filter(key => valid.includes(key)),
        }
      }
    }
    catch {}
    return { keys: currentKeys(), hidden: [] }
  }

  const config = ref<ColumnConfig>(load())

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(config.value))
    }
    catch {}
  }

  watch(columns, () => {
    const valid = currentKeys()
    const kept = config.value.keys.filter(key => valid.includes(key))
    const missing = valid.filter(key => !kept.includes(key))
    if (missing.length) {
      config.value.keys = [...kept, ...missing]
      save()
    }
    const hidden = config.value.hidden.filter(key => valid.includes(key))
    if (hidden.length !== config.value.hidden.length) {
      config.value.hidden = hidden
      save()
    }
  })

  const visibleColumns = computed<KeyedColumn[]>(() => {
    const hidden = new Set(config.value.hidden)
    return config.value.keys
      .filter(key => !hidden.has(key))
      .map(key => columns.value.find(column => column.key === key))
      .filter((column): column is KeyedColumn => Boolean(column))
  })

  const columnOptions = computed(() =>
    config.value.keys.map(key => ({
      key,
      title: String(columns.value.find(column => column.key === key)?.title || key),
    })),
  )

  function isColumnVisible(key: string) {
    return !config.value.hidden.includes(key)
  }

  function toggleColumn(key: string) {
    const hidden = new Set(config.value.hidden)
    if (hidden.has(key))
      hidden.delete(key)
    else
      hidden.add(key)
    config.value.hidden = [...hidden]
    save()
  }

  function moveColumn(key: string, direction: 'up' | 'down') {
    const keys = [...config.value.keys]
    const index = keys.indexOf(key)
    const target = direction === 'up' ? index - 1 : index + 1
    if (index < 0 || target < 0 || target >= keys.length) {
      return
    }
    const current = keys[index]
    keys[index] = keys[target]
    keys[target] = current
    config.value.keys = keys
    save()
  }

  function resetColumns() {
    config.value = { keys: currentKeys(), hidden: [] }
    save()
  }

  return {
    visibleColumns,
    columnOptions,
    isColumnVisible,
    toggleColumn,
    moveColumn,
    resetColumns,
  }
}
