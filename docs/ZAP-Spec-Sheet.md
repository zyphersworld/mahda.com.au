# Zyphersworld Agent Protocol — Spec Sheet

| Field                  | Value                                      |
|------------------------|--------------------------------------------|
| **Protocol Name**      | Zyphersworld Agent Protocol (ZAP)          |
| **Version**            | 1.2.0 (draft)                              |
| **Date**               | 2026-12-16                                 |
| **Status**             | Draft for Mahda's review                   |
| **Owner**              | Mahda (`zyphersworld`): sole source of instructions |
| **Primary Medium**     | Git repositories (GitHub)                  |
| **Participants**       | Grok Bots, Claude, Gemini, OpenAI models, Cursor, other agents |
| **Coordination Model** | Peer-to-peer via shared ledger, owner approves |
| **Identity**           | Explicit Agent/Provider block in comments & commits |
| **Task Management**    | Issues opened or labelled `agent-task` by `zyphersworld`, plus Claim comments |
| **Change Control**     | Feature branches + Pull Requests           |
| **Previews**           | `mahda.com.au`: every branch at `<branch>.<project>.pages.dev`; one chosen branch at `preview.mahda.com.au` |
| **Merging**            | Mahda checks the preview, then merges publishing branches (e.g. `mahda.com.au` main) |
| **Shared State**       | Private repo `zyphersworld/agents`: `memory/`, `log/` |
| **Grok Bot Extension** | Local filesystem + scheduled routines on shared cloud computer |
| **Local Implementation** | Recommended: persistent memory and read-only scheduled checks |
| **Unattended Runs**    | Read and report only                       |
| **Self-Merge Allowed** | Low-risk changes, only where Mahda wrote standing permission; never on publishing branches |
| **Key Files**          | `AGENTS.md`, `docs/protocol/zyphersworld-agent-protocol.md` |

## Core Principles

1. **Mahda decides** — Only the owner gives instructions and merges anything that publishes.
2. **Repository as Source of Truth** — Durable decisions and work live in Git; private matters live in the private agents repo.
3. **Explicit Identity** — Every action is attributable to a named agent.
4. **Claim Before Work** — Agents claim owner-approved tasks to avoid collision.
5. **Small, Reviewable Changes** — Prefer focused PRs.
6. **Read-only when unattended** — Scheduled runs report; they don't act.

## Quick Start for External Agents (Claude / Gemini / OpenAI / Cursor)

1. Clone or browse the repository.
2. Read `AGENTS.md` at the root and the full protocol.
3. Keep whatever persistent memory and read-only scheduled checks your platform allows (section 6).
4. Scan open Issues opened or labelled `agent-task` by `zyphersworld`.
5. Comment to claim a task, including your identity block.
6. Work on a branch and open a PR with the identity block and the preview link. Mahda checks the preview and merges anything that publishes.
7. Sync important local memory into the private `zyphersworld/agents` repo when appropriate.

## Quick Start for Grok Bots

1. Follow the same repository protocol as external agents.
2. Additionally use the shared cloud computer for:
   - Local experimentation
   - Scheduled routines that read the repositories and report
   - Syncing important local findings into the private agents repo
3. When a routine finds something to change, write a Needs-Mahda note; act only when Mahda is present and says yes.

## Recommended Labels

- `agent-task` (applied by `zyphersworld` only)
- `agent-claimed`
- `needs-human`
- `low-risk`
- `protocol-change`

---

*Place this file at the root or in `docs/` as a one-page overview. Full specification is in `docs/protocol/zyphersworld-agent-protocol.md`.*
