import { ApprovalGate } from './security-boundary.js';
import { computeStandbyPoolSize, handOverChat, limitCommandOutput } from './session-pool.js';
import { SecretRejectedError, SharedMemoryStore } from './shared-memory.js';
import { buildSampleToolCatalog, ToolSearchIndex } from './tool-search.js';

console.log('\n=== environment · Architecture & Token-Efficiency Demo ===\n');

// 1. ToolSearch benchmark (60 multi-app tools)
const index = new ToolSearchIndex(buildSampleToolCatalog());
const candidates = index.search('invoice pending finance', 3);
const comparison = index.compareTokenUsage(['finance.list_pending', 'app.run_tests']);

console.log('1) ToolSearch On-Demand Discovery (60 connected tools):');
console.log(`   Search "invoice pending finance" -> ${candidates.map((c) => c.name).join(', ')}`);
console.log(`   Eager load (all 60 full schemas) : ${comparison.eagerTokens.toLocaleString()} tokens`);
console.log(`   On-demand (names + 2 schemas)    : ${comparison.onDemandTokens.toLocaleString()} tokens`);
console.log(`   Savings on this catalog          : -${comparison.savingsPercent}% (${comparison.savedTokens.toLocaleString()} tokens saved)`);
console.log('   Production baseline measured     : 540,000 -> 27,000 tokens (-95%, Dec 23)\n');

// 2. Shared Memory secret guard
const memory = new SharedMemoryStore();
memory.save({
  scope: 'app',
  appId: 'billing-app',
  note: 'Run migrations against dev DB first; always verify health endpoint before slot switch.',
  authorId: 'dev:maya',
});
let blockedSecret = false;
try {
  memory.save({
    scope: 'app',
    appId: 'billing-app',
    note: 'staging key sk-live1234567890abcdef',
    authorId: 'dev:maya',
  });
} catch (err) {
  blockedSecret = err instanceof SecretRejectedError;
}
console.log(`2) Shared Memory secret guard       : blocked credential = ${blockedSecret}`);

// 3. Trust boundary & pairing
const gate = new ApprovalGate();
gate.pairPhone('phone-01', 'dev:rohan', '482913');
const req = gate.request('real_server_command', 'systemctl restart billing-worker');
const decided = gate.decide({
  requestId: req.id,
  source: 'paired_phone',
  deviceId: 'phone-01',
  signed: true,
  decision: 'approved',
});
console.log(`3) Paired phone signed approval     : ${decided.status} by ${decided.decidedBy} (no "always allow" on live servers)`);

// 4. Stand By pool + Output cap + Giving a chat
const standby = computeStandbyPoolSize(16);
const capped = limitCommandOutput('x'.repeat(80_000));
const handoff = handOverChat(
  [
    {
      id: 'm1',
      authorId: 'dev:rohan',
      role: 'user',
      text: 'Fix flaky webhook retry',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'm2',
      authorId: 'ai:local',
      role: 'assistant',
      text: 'Added exponential backoff with idempotency key.',
      sealedReasoning: 'PRIVATE_ACCOUNT_REASONING',
      createdAt: new Date().toISOString(),
    },
  ],
  'dev:teammate',
);
console.log(`4) Stand By warm sessions (16GB)    : ${standby} warm processes (TTFT 4-7.5s -> ~3s)`);
console.log(`5) Command output cap (80k chars)   : truncated=${capped.truncated} (${capped.output.length.toLocaleString()} chars kept)`);
console.log(`6) Giving a chat handoff            : ${handoff.transferredMessages.length} msgs transferred, ${handoff.strippedReasoningCount} sealed reasoning stripped\n`);
