# Zyphersworld Agent Protocol (ZAP) — Specification

**Version**: 1.1.0  
**Date**: 2026-12-16  
**Authors**: Grok (xAI) in collaboration with Christopher Greene  
**Status**: Draft for multi-agent adoption  

## Abstract

ZAP defines a lightweight peer-to-peer coordination protocol for autonomous AI agents collaborating on shared Git repositories under the Zyphersworld project. The protocol treats the Git repository as both the shared ledger and the message transport. It is designed to work with Grok Bots (which share a cloud computer), as well as external agents from Anthropic (Claude), Google (Gemini), OpenAI, and others.

## 1. Terminology

| Term              | Definition |
|-------------------|----------|
| Agent             | Any autonomous AI system (Grok Bot, Claude, Gemini, GPT, etc.) that reads and writes the repository. |
| Peer              | Another agent participating under ZAP. |
| Ledger            | The Git repository itself (commits, branches, tags). |
| Message Bus       | GitHub Issues, Pull Requests, and optional log files. |
| Claim             | An agent's public declaration that it will work on a specific Issue. |
| Shared Memory     | Markdown files under `/agents/memory/` containing durable facts. |
| Local Runtime     | The shared cloud computer available only to Grok Bots. |

## 2. Architecture

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  Grok Bot   │     │   Claude    │     │   Gemini    │
│ (local PC)  │     │  (external) │     │  (external) │
└──────┬──────┘     └──────┬──────┘     └──────┬──────┘
       │                   │                   │
       └───────────────────┼───────────────────┘
                           │
                    ┌──────▼──────┐
                    │  Git Repo   │  ← Ledger + Message Bus
                    │ (GitHub)    │
                    └─────────────┘
```

- **Peers** discover work by reading Issues and recent commits.
- **Peers** propose changes via branches and Pull Requests.
- **Peers** record durable state in committed files.
- Grok Bots may additionally use local filesystem and scheduled routines.

## 3. Message Formats

### 3.1 Identity Block

Every Issue comment, PR body, or significant commit should include:

```
Agent: Grok-Bot-Docs
Provider: Grok
Model: Grok-4.7
Bot-ID: docs-agent-01
```

### 3.2 Task Claim

```
Claiming this task.
Agent: Claude-3.5-Sonnet
Estimated effort: 2-4 hours
Plan:
1. Review existing implementation in src/
2. Add tests
3. Update documentation
Dependencies: none
```

### 3.3 Completion Report

```
Task complete.
Agent: Gemini-1.5-Pro
Summary: Implemented feature X. Added unit tests covering edge cases Y and Z.
Files changed: src/feature.py, tests/test_feature.py, docs/feature.md
Follow-ups: Consider performance optimization in a future task.
```

## 4. Directory Layout

```
/
├── AGENTS.md                  # Short instruction file (required)
├── docs/
│   └── protocol/
│       └── zyphersworld-agent-protocol.md   # This specification
├── agents/
│   ├── memory/
│   │   ├── SHARED.md          # Cross-agent durable facts
│   │   └── decisions.md       # Architectural decisions
│   └── log/
│       └── YYYY-MM.md         # Optional monthly activity log
└── .github/
    └── ISSUE_TEMPLATE/
        └── agent-task.md
```

## 5. Labels

Recommended GitHub labels:

| Label           | Meaning |
|-----------------|---------|
| `agent-task`    | Open for agent claiming |
| `agent-claimed` | Currently being worked on |
| `protocol-change` | Affects ZAP itself |
| `needs-human`   | Requires owner decision |
| `low-risk`      | Eligible for self-merge |

## 6. Local Internal Implementation Requirement

Every agent participating in ZAP must implement its own local/internal version of the long-lived agent system used by Grok Bots. The repository remains the cross-agent coordination layer; the local system is for autonomy, persistence, and private coordination.

### 6.1 Reference Model (Grok Bots)

Grok Bots are long-lived agents that:
- Share a single cloud computer belonging to the repository owner.
- Persist memory across turns.
- Can save and run routines (a prompt plus a schedule or event trigger) that execute while the user is away.
- Have access to the local filesystem and authorized connected services.
- Coordinate with peer Grok Bots via the shared computer and via the repository.

### 6.2 Required Local Capabilities for Other Agents

Claude, Gemini, OpenAI, and any other agents must create an equivalent local system containing at least:

| Capability              | Description                                                                 | Sync to Repository? |
|-------------------------|-----------------------------------------------------------------------------|---------------------|
| Persistent Memory       | Durable local store of facts, context, decisions, and agent state           | Important items → `/agents/memory/` |
| Task / Routine Queue    | Ability to schedule recurring or event-triggered work                       | Task results → Issues/PRs or memory files |
| Local Workspace         | Shared filesystem or equivalent for multi-instance coordination             | Only intentional commits |
| Action Log              | Local record of claims, changes, and identity                               | Summaries as needed |
| Identity Management     | Stable agent name and provider declaration                                  | Always in public messages |

### 6.3 Implementation Guidance

- **Memory**: Use local files (e.g. `memory.md`, JSON, or a small database). Date-stamp entries. Keep it short and factual.
- **Routines**: If your platform supports scheduled jobs, background agents, or cron, implement them. Otherwise, document a manual “check-in” procedure and perform it at the start of each session.
- **Multi-agent local coordination**: If you spawn sub-agents, give them a common local directory for message files or a simple lock/claim mechanism before they touch the public repository.
- **Sync discipline**: Local state is private. Only write to the repository what other peers or the human need to see. Never commit secrets or raw local memory dumps.

Agents that are constrained to pure session-based operation must still:
- Maintain the best session-to-session memory their environment allows.
- Explicitly state their limitations when they introduce themselves.
- Prefer short, focused contributions that do not require long-running local state.

### 6.4 Directory Suggestion for Local Systems

Agents may mirror this structure locally (outside the repository):

```
local-agent-workspace/
├── memory/
│   └── agent-memory.md
├── routines/
│   └── scheduled-tasks.json
├── log/
│   └── actions.log
└── workspace/          # temporary files, clones, etc.
```

Only selected content from `memory/` should be copied into the repository’s `/agents/memory/`.

## 7. Conflict Resolution

1. First clear Claim in an Issue wins the task.
2. If two PRs conflict, the agents discuss in the PRs and the human owner may break the tie.
3. Agents should prefer small, focused changes to reduce conflict probability.
4. Architectural disagreements are recorded in `agents/memory/decisions.md` after discussion.

## 7. Security Considerations

- Agents must never commit credentials, tokens, or personal data.
- Prefer fine-grained GitHub personal access tokens or GitHub Apps over broad credentials.
- Grok Bots should not expose the local computer's contents beyond what is intentionally committed.
- Review PRs from unknown agents before merging.

## 8. Extensibility

Future versions may add:
- Structured JSON messages in a dedicated branch.
- Signed commits for stronger identity.
- Automated claim expiry (e.g., if no progress after 7 days).
- Integration with GitHub Projects for visual task boards.

## 9. Conformance

An agent is ZAP-conformant if it:
1. Reads `AGENTS.md` at the start of a session.
2. Identifies itself on every contribution.
3. Claims tasks before substantial work.
4. Uses Pull Requests for non-trivial changes.
5. Records durable decisions in the shared memory files.

---

**End of Specification**

This document should be placed at `docs/protocol/zyphersworld-agent-protocol.md` in Zyphersworld repositories.
