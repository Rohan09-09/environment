export interface ToolDefinition {
  name: string;
  namespace: string;
  summary: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface TokenComparison {
  totalTools: number;
  eagerTokens: number;
  onDemandTokens: number;
  loadedToolNames: string[];
  savedTokens: number;
  savingsPercent: number;
}

/** Rough BPE-style estimator (~4 chars per token) for reproducible benchmarks. */
export function estimateTokens(payload: unknown): number {
  const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload);
  return Math.ceil(serialized.length / 4);
}

/**
 * Models Environment's ToolSearch pattern:
 * Local AI sees ONLY tool names up front and fetches full schemas on demand.
 */
export class ToolSearchIndex {
  private readonly tools = new Map<string, ToolDefinition>();

  constructor(tools: ToolDefinition[] = []) {
    for (const tool of tools) this.register(tool);
  }

  register(tool: ToolDefinition): void {
    this.tools.set(tool.name, tool);
  }

  /** Lightweight name-only catalog exposed at turn start. */
  listNames(): string[] {
    return [...this.tools.keys()].sort();
  }

  /** Keyword lookup returning candidate tool names + one-line summaries. */
  search(query: string, limit = 5): Array<{ name: string; namespace: string; summary: string }> {
    const terms = query
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const scored = [...this.tools.values()]
      .map((tool) => {
        const haystack = `${tool.name} ${tool.namespace} ${tool.summary} ${tool.description}`.toLowerCase();
        const score = terms.reduce((acc, term) => acc + (haystack.includes(term) ? 1 : 0), 0);
        return { tool, score };
      })
      .filter((x) => x.score > 0 || terms.length === 0)
      .sort((a, b) => b.score - a.score || a.tool.name.localeCompare(b.tool.name))
      .slice(0, limit);

    return scored.map(({ tool }) => ({
      name: tool.name,
      namespace: tool.namespace,
      summary: tool.summary,
    }));
  }

  /** Fetch full JSON schema strictly for the tool(s) the agent actually needs. */
  describe(names: string[]): ToolDefinition[] {
    const out: ToolDefinition[] = [];
    for (const name of names) {
      const found = this.tools.get(name);
      if (found) out.push(found);
    }
    return out;
  }

  compareTokenUsage(neededToolNames: string[]): TokenComparison {
    const allTools = [...this.tools.values()];
    const eagerTokens = estimateTokens(allTools);
    const nameIndexTokens = estimateTokens(this.listNames());
    const fetchedSchemas = this.describe(neededToolNames);
    const fetchedTokens = estimateTokens(fetchedSchemas);
    const onDemandTokens = nameIndexTokens + fetchedTokens;
    const savedTokens = Math.max(eagerTokens - onDemandTokens, 0);
    const savingsPercent = eagerTokens === 0 ? 0 : Math.round((savedTokens / eagerTokens) * 1000) / 10;

    return {
      totalTools: allTools.length,
      eagerTokens,
      onDemandTokens,
      loadedToolNames: fetchedSchemas.map((t) => t.name),
      savedTokens,
      savingsPercent,
    };
  }
}

/** Generates a realistic 60-tool multi-app MCP catalog with full verbose schemas. */
export function buildSampleToolCatalog(): ToolDefinition[] {
  const namespaces: Array<{ ns: string; actions: string[] }> = [
    { ns: 'app', actions: ['read_file', 'write_file', 'search_code', 'run_tests', 'git_status', 'git_diff'] },
    { ns: 'page', actions: ['open_url', 'click_element', 'fill_input', 'capture_screenshot', 'read_dom', 'assert_text'] },
    { ns: 'deploy', actions: ['preview_start', 'preview_stop', 'check_health', 'promote_slot', 'rollback', 'list_releases'] },
    { ns: 'db', actions: ['describe_schema', 'run_readonly_query', 'list_migrations', 'explain_plan', 'table_counts', 'backup_status'] },
    { ns: 'issues', actions: ['list_open', 'get_issue', 'create_issue', 'update_stage', 'add_comment', 'link_commit'] },
    { ns: 'crm', actions: ['find_account', 'get_deal', 'list_contacts', 'log_note', 'update_stage', 'export_summary'] },
    { ns: 'hr', actions: ['list_roles', 'get_candidate', 'score_profile', 'schedule_round', 'send_update', 'list_members'] },
    { ns: 'finance', actions: ['get_invoice', 'list_pending', 'create_draft', 'check_po', 'sync_ledger', 'aging_report'] },
    { ns: 'storage', actions: ['list_folder', 'upload_asset', 'get_metadata', 'move_file', 'create_folder', 'share_link'] },
    { ns: 'alerts', actions: ['list_incidents', 'ack_alert', 'get_logs', 'tail_errors', 'check_uptime', 'post_digest'] },
  ];

  const tools: ToolDefinition[] = [];
  for (const { ns, actions } of namespaces) {
    for (const action of actions) {
      const name = `${ns}.${action}`;
      tools.push({
        name,
        namespace: ns,
        summary: `Execute ${action.replace(/_/g, ' ')} inside the ${ns} integration.`,
        description:
          `Performs the "${action}" operation against the connected ${ns} service using scoped credentials, ` +
          `structured validation, idempotency protection, and full audit logging. Returns normalized JSON with ` +
          `execution metadata, correlation identifiers, and typed error details whenever preconditions fail. ` +
          `Intended for automated assistant workflows where callers should inspect required fields, pagination limits, ` +
          `and safety constraints before executing state-changing actions against shared team environments.`,
        inputSchema: {
          type: 'object',
          additionalProperties: false,
          required: ['workspaceId', 'targetId'],
          properties: {
            workspaceId: { type: 'string', description: 'Unique workspace identifier enforcing tenant isolation and RBAC checks.' },
            targetId: { type: 'string', description: 'Primary record, file, issue, or resource identifier operated on by this tool.' },
            payload: {
              type: 'object',
              description: 'Optional structured fields matching the target service schema, validated before transmission.',
              properties: {
                filters: { type: 'array', items: { type: 'string' }, description: 'Structured predicate filters applied server-side.' },
                limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Maximum number of records returned in one page.' },
                cursor: { type: 'string', description: 'Opaque pagination token returned by a previous call.' },
                reason: { type: 'string', description: 'Human-readable audit reason attached to the resulting event entry.' },
                dryRun: { type: 'boolean', description: 'When true, validates arguments and reports planned effects without mutating state.' },
                idempotencyKey: { type: 'string', description: 'Caller-supplied token guaranteeing safe retries without duplicate side effects.' },
              },
            },
          },
        },
      });
    }
  }
  return tools;
}
