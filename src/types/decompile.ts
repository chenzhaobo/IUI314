export interface ModulePackageMapRow {
  id: string
  module_id: string
  module_name: string
  module_code: string
  product_line?: string | null
  project_group_id?: string | null
  project_group_code?: string | null
  project_group_name?: string | null
  business_area?: string | null
  product_domain?: string | null
  cloud_name?: string | null
  source_id: string
  source_code?: string | null
  source_name?: string | null
  package_name: string
  package_exists?: boolean
  package_status?: string | null
  app_number?: string | null
  app_name?: string | null
  package_project_group_code?: string | null
  package_project_group_name?: string | null
  repository_id?: string | null
  decompiled_at?: string | null
  java_files?: number | null
  remark?: string | null
  created_by?: string | null
  updated_by?: string | null
  created_at?: string | null
  updated_at?: string | null
}

export type DecompileUpdateChange = 'added' | 'updated' | 'unchanged' | 'placeholder' | 'error'

export interface DecompileUpdatePreviewRow {
  package_name: string
  change: DecompileUpdateChange
  previous_status?: string | null
  previous_message?: string | null
  decompiled_at?: string | null
  remote_bytes?: number | null
  remote_modified?: string | null
  jar_entries?: number | null
  inner_generate_time?: string | null
  commit_id?: string | null
  zip_id?: string | null
  message?: string | null
}

export interface DecompileUpdatePreviewSummary {
  total: number
  added: number
  updated: number
  changed: number
  unchanged: number
  placeholder: number
  error: number
}

export interface DecompileUpdatePreviewResult {
  source_id: string
  source_name?: string | null
  index_url?: string | null
  generated_at: string
  summary: DecompileUpdatePreviewSummary
  packages: DecompileUpdatePreviewRow[]
}
