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
