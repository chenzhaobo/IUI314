export enum ApiMcpCatalog {
  catalog = '/ai/mcp/catalog',
}

export enum ApiMcpSkill {
  get = '/ai/skill/pull/get',
}

export interface McpCapability {
  id: string
  name: string
  description: string
  kind: 'query' | 'action'
  params_schema: Record<string, unknown> | null
}

export interface McpSkillSummary {
  skill_code: string
  skill_name: string
  description: string | null
  version: number
  updated_at: string
  tags: string[] | null
}

export interface McpDomain {
  key: string
  name: string
  description: string
  capability_count: number
  query_count: number
  action_count: number
  skill_count: number
  capabilities: McpCapability[]
  skills: McpSkillSummary[]
}

export interface McpCapabilityView extends McpCapability {
  domain_key: string
  domain_name: string
}

export interface McpSkillView extends McpSkillSummary {
  domain_key: string
  domain_name: string
}

export interface McpDefaultTool {
  name: string
  description: string
}

export interface McpConnection {
  server_name: string
  http_endpoint: string
  http_method: string
  stdio_command: string
  protocol: string
  auth_hint: string
  default_tools: McpDefaultTool[]
}

export interface McpCatalogSummary {
  domain_total: number
  capability_total: number
  query_total: number
  action_total: number
  skill_total: number
}

export interface McpCatalogResponse {
  generated_at: string
  permission_mode: 'wildcard' | 'role' | string
  summary: McpCatalogSummary
  connection: McpConnection
  domains: McpDomain[]
}

export interface McpSkillContent {
  skill_code: string
  skill_name: string
  domain: string
  description: string | null
  version: number
  updated_at: string
  content: string
  files: unknown[]
  source: string
}
