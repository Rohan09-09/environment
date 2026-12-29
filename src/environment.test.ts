import { describe, expect, it } from 'vitest';
import { ApprovalGate, SecurityBoundaryError } from './security-boundary.js';
import {
  buildCompactContext,
  computeStandbyPoolSize,
  handOverChat,
  limitCommandOutput,
  MAX_COMMAND_OUTPUT_CHARS,
} from './session-pool.js';
import { SecretRejectedError, SharedMemoryStore } from './shared-memory.js';
import { buildSampleToolCatalog, ToolSearchIndex } from './tool-search.js';

describe('ToolSearchIndex', () => {
  it('reduces token overhead dramatically versus eager schema loading', () => {
    const index = new ToolSearchIndex(buildSampleToolCatalog());
    expect(index.listNames().length).toBe(60);

    const hits = index.search('invoice pending finance', 5);
    expect(hits.some((h) => h.name === 'finance.list_pending')).toBe(true);

    const stats = index.compareTokenUsage(['finance.list_pending', 'app.run_tests']);
    expect(stats.onDemandTokens).toBeLessThan(stats.eagerTokens);
    expect(stats.savingsPercent).toBeGreaterThan(80);
  });
});

describe('SharedMemoryStore', () => {
  it('accepts normal notes and rejects credentials/secrets', () => {
    const store = new SharedMemoryStore();
    store.save({ scope: 'global', note: 'Prefer strict TypeScript and typed error codes.', authorId: 'u1' });
    store.save({ scope: 'app', appId: 'app-a', note: 'Run unit tests before preview.', authorId: 'u1' });

    expect(store.contextForApp('app-a').length).toBe(2);
    expect(store.contextForApp('app-b').length).toBe(1);

    expect(() =>
      store.save({ scope: 'app', appId: 'app-a', note: 'token=supersecretvalue999', authorId: 'u1' }),
    ).toThrow(SecretRejectedError);

    expect(() =>
      store.save({ scope: 'app', appId: 'app-a', note: 'postgres://admin:pass123@db.local/prod', authorId: 'u1' }),
    ).toThrow(SecretRejectedError);
  });
});

describe('ApprovalGate security boundaries', () => {
  it('blocks website, service, helper, and unsigned phone approvals', () => {
    const gate = new ApprovalGate();
    const req = gate.request('pc_action', 'npm run deploy:check');

    expect(() => gate.decide({ requestId: req.id, source: 'website', decision: 'approved' })).toThrow(SecurityBoundaryError);
    expect(() => gate.decide({ requestId: req.id, source: 'service', decision: 'approved' })).toThrow(SecurityBoundaryError);
    expect(() => gate.decide({ requestId: req.id, source: 'helper', decision: 'approved' })).toThrow(SecurityBoundaryError);

    gate.pairPhone('p1', 'u1', '123456');
    expect(() =>
      gate.decide({ requestId: req.id, source: 'paired_phone', deviceId: 'p1', signed: false, decision: 'approved' }),
    ).toThrow(SecurityBoundaryError);

    const first = gate.decide({ requestId: req.id, source: 'paired_phone', deviceId: 'p1', signed: true, decision: 'approved' });
    expect(first.status).toBe('approved');
    expect(first.decidedBy).toBe('paired_phone');

    // First answer wins
    const second = gate.decide({ requestId: req.id, source: 'pc', decision: 'denied' });
    expect(second.status).toBe('approved');
    expect(second.decidedBy).toBe('paired_phone');
  });

  it('forbids "always allow" on real server commands and restricts locked Helper', () => {
    const gate = new ApprovalGate();
    expect(() => gate.setAlwaysAllow('real_server_command', 'systemctl *')).toThrow(SecurityBoundaryError);
    gate.setAlwaysAllow('code_copy_edit', 'src/*');

    expect(() => gate.assertHelperAllowed('sudo_admin')).toThrow(SecurityBoundaryError);
    expect(() => gate.assertHelperAllowed('drop_live_db')).toThrow(SecurityBoundaryError);
    expect(() => gate.assertHelperAllowed('edit_copy')).not.toThrow();
  });
});

describe('Session pool, output cap & chat handoff', () => {
  it('scales warm Stand By sessions between 2 and 5 based on RAM', () => {
    expect(computeStandbyPoolSize(8)).toBe(2);
    expect(computeStandbyPoolSize(16)).toBe(3);
    expect(computeStandbyPoolSize(24)).toBe(4);
    expect(computeStandbyPoolSize(64)).toBe(5);
  });

  it('caps command outputs at 30,000 chars and strips sealed reasoning on chat handoff', () => {
    const big = limitCommandOutput('a'.repeat(50_000));
    expect(big.truncated).toBe(true);
    expect(big.output.length).toBeLessThanOrEqual(MAX_COMMAND_OUTPUT_CHARS);

    const messages = Array.from({ length: 6 }, (_, i) => ({
      id: `m-${i}`,
      authorId: 'u1',
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      text: `Step ${i}`,
      sealedReasoning: i % 2 === 1 ? 'SECRET_REASONING' : undefined,
      createdAt: new Date().toISOString(),
    }));

    const handoff = handOverChat(messages, 'u2');
    expect(handoff.strippedReasoningCount).toBe(3);
    expect(handoff.transferredMessages.every((m) => !('sealedReasoning' in m))).toBe(true);

    const compact = buildCompactContext(messages, 2);
    expect(compact.totalHumanMessages).toBe(6);
    expect(compact.recent.length).toBe(2);
    expect(compact.summary).toContain('4 earlier message(s)');
  });
});
