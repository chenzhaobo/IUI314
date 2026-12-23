export enum ApiDataQuery {
  list = '/system/data-query-table/list',
  edit = '/system/data-query-table/edit',
  sync = '/system/data-query-table/sync',
}

export interface DataQueryTable {
  id: string
  table_name: string
  display_name: string
  domain: string
  description: string | null
  status: string
  sort_order: number
  created_at: string | null
  updated_at: string | null
}

export interface DataQuerySyncResult {
  added: number
  total: number
}
