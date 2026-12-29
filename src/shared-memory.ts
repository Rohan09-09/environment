export interface MemoryEntry {
  id: string;
  scope: 'global' | 'app';
  appId?: string;
  note: string;
  authorId: string;
  createdAt: string;
}

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'API key prefix (sk- / ghp_ / AKIA)', regex: /\b(sk-[a-zA-Z0-9_-]{12,}|ghp_[a-zA-Z0-9]{20,}|AKIA[0-9A-Z]{16})\b/ },
  { label: 'Private key block', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { label: 'Bearer / JWT token', regex: /\bBearer\s+[A-Za-z0-9\-._~+/]+=*\b|\beyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/ },
  { label: 'Password assignment', regex: /\b(password|passwd|secret|api[_-]?key|token)\s*[:=]\s*["']?[^\s"']{6,}/i },
  { label: 'Connection string with credentials', regex: /(postgres|mysql|mongodb|redis):\/\/[^:\s]+:[^@\s]+@/i },
];

export class SecretRejectedError extends Error {
  readonly matchedRule: string;

  constructor(matchedRule: string) {
    super(`Shared memory rejected: looks like a secret (${matchedRule}).`);
    this.name = 'SecretRejectedError';
    this.matchedRule = matchedRule;
  }
}

/**
 * Per-app and global Shared Memory store.
 * Every teammate's local AI session starts with relevant entries — secrets are refused.
 */
export class SharedMemoryStore {
  private readonly entries: MemoryEntry[] = [];
  private counter = 0;

  save(input: { scope: 'global' | 'app'; appId?: string; note: string; authorId: string }): MemoryEntry {
    if (input.scope === 'app' && !input.appId) {
      throw new Error('appId is required when saving app-scoped memory.');
    }

    for (const rule of SECRET_PATTERNS) {
      if (rule.regex.test(input.note)) {
        throw new SecretRejectedError(rule.label);
      }
    }

    this.counter += 1;
    const entry: MemoryEntry = {
      id: `MEM-${this.counter}`,
      scope: input.scope,
      ...(input.scope === 'app' ? { appId: input.appId } : {}),
      note: input.note.trim(),
      authorId: input.authorId,
      createdAt: new Date().toISOString(),
    };
    this.entries.push(entry);
    return entry;
  }

  contextForApp(appId: string): MemoryEntry[] {
    return this.entries.filter((e) => e.scope === 'global' || e.appId === appId);
  }
}
