import type { ModulePackageMapRow } from '@/types/decompile'

import { ApiPerfModule } from '@/api/perfApis'
import { ApiSecDecompile } from '@/api/sechubApis'
import { getAction, postAction } from '@/hooks'

export interface ModuleOption {
  id: string
  name: string
  module_code?: string
  code?: string
  product_line?: string
}

export interface DecompilePackageOption {
  package_name: string
  status?: string
  app_number?: string | null
  app_name?: string | null
  java_files?: number | null
}

export interface ModulePackageMapQuery {
  keyword?: string
  source_id?: string
  product_line?: string
  page_num: number
  page_size: number
}

export interface ModulePackageMapSavePayload {
  id?: string
  module_id: string
  source_id: string
  package_name: string
  remark?: string
}

export interface ModulePackageMapListResponse {
  list: ModulePackageMapRow[]
  total: number
}

export async function fetchModulePackageMaps(query: ModulePackageMapQuery): Promise<ModulePackageMapListResponse | null> {
  const data = await getAction<ModulePackageMapListResponse>(ApiSecDecompile.modulePackageList, query)
  if (!data)
    return null
  return {
    list: Array.isArray(data.list) ? data.list : [],
    total: data.total || 0,
  }
}

export function saveModulePackageMap(payload: ModulePackageMapSavePayload): Promise<string | null> {
  return postAction<string>(ApiSecDecompile.modulePackageSave, payload)
}

export async function deleteModulePackageMap(id: string): Promise<boolean> {
  return (await postAction<string>(ApiSecDecompile.modulePackageDelete, { id })) !== null
}

export async function searchModuleOptions(keyword: string): Promise<ModuleOption[]> {
  const data = await getAction<{ list?: ModuleOption[] } | ModuleOption[]>(ApiPerfModule.getList, {
    page_num: 1,
    page_size: 100,
    keyword: keyword || undefined,
  })
  const list = Array.isArray(data) ? data : (data?.list || [])
  return list.map(item => ({
    id: String(item.id).trim(),
    name: item.name || '',
    module_code: item.module_code,
    code: item.code,
    product_line: item.product_line,
  }))
}

export async function fetchDecompilePackageOptions(sourceId: string): Promise<DecompilePackageOption[]> {
  const data = await getAction<{ list?: DecompilePackageOption[] }>(ApiSecDecompile.packageList, {
    source_id: sourceId,
    page_size: 500,
  })
  return Array.isArray(data?.list) ? data.list : []
}
