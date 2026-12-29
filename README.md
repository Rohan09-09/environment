<p align="center">
  <img src="docs/assets/hero-banner.svg" alt="environment — One Screen. Every Server. Zero Wasted Tokens." width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Visibility-Private-475569?style=flat-square" alt="Private" />
  <img src="https://img.shields.io/badge/Version-0.6.5-0EA5E9?style=flat-square" alt="Version 0.6.5" />
  <img src="https://img.shields.io/badge/Tokens-540k%20%E2%86%92%2027k%20(-95%25)-10B981?style=flat-square" alt="Token reduction" />
  <img src="https://img.shields.io/badge/Tests-6%2F6%20passing-22C55E?style=flat-square" alt="Tests passing" />
</p>

<p align="center">
  <strong>One workspace to work on every app, on that app's own server, together with local AI — with on-demand ToolSearch, zero server-side AI logins, live PC + phone sync, and shared team context.</strong>
</p>

---

## Why Environment Exists

Fixing one bug used to mean bouncing across **five disconnected tools**: issue tracker → SSH terminal → editor → preview browser → AI chat. Worse, every engineer's AI only knew its own isolated history.

**Environment** puts the entire loop on one screen and makes the **context belong to the team** — while keeping every AI credential strictly on each person's own PC.

---

## Architecture & Trust Flow

<p align="center">
  <img src="docs/assets/architecture-flow.svg" alt="Environment — Trust & Data Flow" width="100%" />
</p>

### Life of One Prompt

```mermaid
sequenceDiagram
    participant U as Engineer (PC / Phone)
    participant E as Environment (Web + Service + DB)
    participant D as Desktop App (Local AI)
    participant H as App Server Helper

    U->>E: 1. Send message (queued if busy; synced across devices)
    E->>E: 2. Attach Shared Memory, recent activity & app rules
    E->>D: 3. Deliver on outbound socket (signed if from Phone)
    D->>D: 4. Local AI continues warm Stand By session
    D->>D: 5. ToolSearch fetches only needed tool schemas
    D->>H: 6. app tools edit code copy / run tests / preview
    D->>U: 7. Risky steps pause at Approval Card (PC or Paired Phone)
    D-->>E: 8. Slim stream + live Artifacts sync back to all windows
```

---

## Token & Latency Optimizations

<p align="center">
  <img src="docs/assets/token-optimization.svg" alt="Token & Latency Wins — 540,000 to 27,000 tokens" width="100%" />
</p>

| Optimization | Mechanism | Measured Result |
|---|---|---|
| **`ToolSearch` (on-demand)** | Local AI sees only **tool names** up front and loads full schemas only when needed (runs in local AI, *not* the Helper) | **`540,000 → 27,000 tokens` (-95%)** *(Dec 23 baseline; full personal connections/skills start at `41k–77k` today)* |
| **Warm `Stand by` pool** | Keeps **2–5 pre-started local AI processes** alive based on PC RAM | First word **`4–7.5s → ~3s`** |
| **Shell-first mobile UI** | Renders interaction shell immediately, defers heavy data | First movement **`0.6–2s → 0.01–0.07s`** |
| **Output cap** | Truncates runaway command outputs keeping head + tail | Hard cap at **`30,000 chars`** |
| **Slim stream + shortening** | Tool lists & sealed reasoning never leave PC; older turns compact to a summary for AI while humans see full history | Faster sync & smaller active context |

---

## Key Concepts

- **`Helper`:** Lightweight daemon on each app's server — handles code copy, git, preview, tests, and `app` tools. Waits **10 minutes** after a dropped connection so work carries on.
- **`Door`:** One-time PC sign-in with your own SSH key + OIDC identity approval + one-time verification token. Environment then works through its own locked login.
- **`Shared Memory`:** Lasting notes per app (or global) that every teammate's AI starts with. **Secrets/passwords are automatically refused.**
- **`Giving a Chat`:** Hand a full conversation to a teammate — everything transfers *except* private reasoning, which stays sealed to the original account.
- **`Freshness`:** Syncs the live server's code (including uncommitted work) on open — secrets stay behind and unfinished work is never overwritten.
- **`Stand by`:** Pre-started warm AI session that already knows the app's tools.
- **`Artifacts`:** Versioned live pages, charts, or mini-apps streaming beside the chat as they're written.

---

## Zero-Trust Security Boundaries

| Actor | Can Do | Cannot Do |
|---|---|---|
| **PC (Desktop App)** | Run local AI, approve cards, use owner's SSH key | Exceed owner's rights |
| **Paired Phone** *(6-digit pair, signed)* | Send, stop, approve what it was shown | Access PC terminal, files, or passwords |
| **`Helper` Login** | Work strictly inside the code copy | Gain admin rights or touch live app / live DB |
| **Website & Service** | Carry messages, store chats/memory/audit log | Approve for PC or type in its terminal |

- **No AI credentials on the server:** Every engineer signs into their own local AI client on their own PC.
- **No `"always allow"` on real servers:** Every live server command is shown in full and requires its own explicit `yes`.
- **First answer wins:** Both PC and paired phone see approval cards; the first valid decision resolves it.
- **Integrity checks:** Installer artifacts are verified against official releases before publishing.

---

## What This Repo Runs (Reference Modules + Tests)

This private reference repo captures Environment's core architecture patterns as **runnable, tested TypeScript** (zero internal credentials, IPs, or proprietary code):

```text
environment/
├── docs/assets/
│   ├── hero-banner.svg        # Platform hero visual
│   ├── architecture-flow.svg  # 4-zone trust & data flow diagram
│   └── token-optimization.svg # 540k -> 27k benchmark & latency cards
├── src/
│   ├── tool-search.ts         # ToolSearch index + 60-tool token benchmark
│   ├── shared-memory.ts       # Per-app/global memory + secret rejection guard
│   ├── security-boundary.ts   # ApprovalGate, 6-digit phone pairing & Helper lock
│   ├── session-pool.ts        # Stand By pool, 30k cap, Giving a Chat & compaction
│   ├── demo.ts                # One-command CLI showcase
│   └── environment.test.ts    # Vitest invariant test suite
└── .github/workflows/ci.yml
```

### Quickstart

```bash
npm install
npm run demo
npm test
```

### Production Build Snapshot *(Reference Notes, Dec 22–29, 2026)*
- `23` service files · `111` UI files · `29` PostgreSQL tables · `131` logged decisions · **`8` connected apps**
- **`1,119` unit tests** + **`402` end-to-end checks** · **`16` access-control gaps closed** · **`14` breakout attempts refused**
- *Honest status:* Freshness & live server commands tested on synthetic servers so far; Windows code-signing & full CI/CD pending on the live app.

## License

MIT © 2026 [Rohan Singh](https://github.com/Rohan09-09)
