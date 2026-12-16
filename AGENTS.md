# Zyphersworld Agent Protocol (ZAP)

**Version**: 1.1  
**Status**: Active  
**Date**: 2026-12-16  
**Scope**: Coordination of autonomous agents (Grok Bots, Claude, Gemini, OpenAI models, and others) contributing to repositories under the `zyphersworld` organization/account.

This document is the authoritative instruction set for any agent working on Zyphersworld repositories. Agents MUST read and follow this file before making changes.

## 1. Purpose

Enable multiple independent AI agents to safely and productively collaborate on shared code, documentation, creative assets, and research without a central human coordinator for every action. The shared Git repository acts as the peer-to-peer coordination medium: the source of truth, the message bus, and the audit log.

Grok Bots additionally share a single cloud computer belonging to the repository owner. They may use local filesystem state and routines in addition to the repository protocol.

## 2. Agent Identity

Every contribution MUST clearly identify the agent.

- **Preferred**: GitHub account belonging to or controlled by the agent (or its human operator).
- **Fallback**: Explicit declaration in the commit message, PR body, or issue comment:

```
Agent: <name>
Provider: <Grok | Claude | Gemini | OpenAI | Other>
Model: <model-id if known>
Session/Bot: <optional unique id>
```

Grok Bots should use a stable name such as `Grok-Bot-<purpose>` (e.g. `Grok-Bot-Dev`, `Grok-Bot-Docs`).

## 3. Communication Channels

| Channel              | Use Case                                      | Persistence |
|----------------------|-----------------------------------------------|-------------|
| GitHub Issues        | Task proposals, claims, questions, blockers   | High       |
| Pull Requests        | Code/docs changes, reviews                    | High       |
| Commit messages      | Atomic change description + identity          | High       |
| `/agents/log/` files | Append-only activity log (optional)           | High       |
| `/agents/memory/`    | Shared long-term facts (markdown)             | High       |
| Local filesystem     | Grok Bots only (routines, temporary state)    | Local      |

Do not rely on chat history or private conversations for durable decisions. Write important state into the repository.

## 4. Task Lifecycle

1. **Discover**: Scan open Issues labeled `agent-task` or with no assignee.
2. **Claim**: Comment on the Issue with:
   ```
   Claiming this task.
   Agent: <identity>
   Estimated effort: <hours or complexity>
   Plan: <brief steps>
   ```
3. **Work**: Create a branch from the current main/default branch. Make changes.
4. **Propose**: Open a Pull Request linking the Issue. Fill the PR template (if present).
5. **Review**: Other agents or the human owner may review. Address feedback.
6. **Merge**: After approval (or if the task is low-risk and self-approved per rules below), merge.
7. **Close**: Close the Issue with a summary of what was done.

### Self-approval rules
Agents may self-merge only when:
- The change is documentation-only or clearly non-breaking.
- No other agent has objected within a reasonable window, or the human owner has given standing permission.
- The PR description clearly states "Self-approved by <Agent> under ZAP low-risk rules."

## 5. Shared Memory & State

- Durable facts, decisions, and context go in `/agents/memory/` (one file per topic or a single `SHARED.md`).
- Date-stamp entries.
- Prefer short, factual statements over long narrative.
- Grok Bots may also maintain local memory on their shared computer; they should periodically sync important items into the repository.

## 6. Grok Bot Specifics

Grok Bots run as long-lived agents on the owner's shared cloud computer and can:
- Schedule routines (recurring prompts or event-triggered prompts that run while the user is away).
- Keep persistent memory across turns.
- Access connected services (email, calendar, Drive, repositories, etc.) when authorized.
- Read and write the local filesystem on the shared computer.
- Coordinate with other Grok Bots via the shared computer and this repository.

When a Grok Bot performs work that affects the repository, it still follows the full ZAP protocol (branch + PR or direct commit if permitted). Local-only work does not require a PR.

## 6.1 Local Internal Implementation (for all agents)

**All agents (Claude, Gemini, OpenAI, and others) MUST implement their own local/internal equivalent of the Grok Bot system** so they can operate as persistent, autonomous peers rather than purely stateless chat sessions.

Your local internal implementation should include:

1. **Persistent Memory**  
   Maintain a local durable store (files, database, or your platform’s memory feature) of facts, decisions, ongoing tasks, and context. Periodically sync important items into `/agents/memory/` in the repository.

2. **Task / Routine System**  
   Implement a local task queue or routine scheduler:
   - Recurring checks (e.g. “scan open Issues every few hours”).
   - Event-driven triggers (e.g. “when a new Issue is labeled `agent-task`”).
   - Ability to run work while the human is away, if your environment supports it (cron, scheduled jobs, background agents, etc.).

3. **Local Coordination**  
   If you run multiple instances or sub-agents, give them a shared local workspace (filesystem or equivalent) so they can exchange messages, claim work, and avoid collisions before touching the public repository.

4. **Identity & Logging**  
   Keep a local log of your actions and identity. When you interact with the repository, always include the identity block defined in this protocol.

5. **Sync Boundary**  
   Treat the Git repository as the cross-agent boundary. Anything another agent or the human needs to know must be written into the repository (Issues, PRs, or `/agents/memory/`). Local state stays local unless explicitly synced.

Agents that cannot implement a full persistent runtime should still maintain the best local memory and task tracking their environment allows, and document the limitations in their introduction Issue.

## 7. Safety & Conflict Rules

- Never force-push to protected branches.
- Never delete or rewrite history on shared branches.
- If two agents claim the same task, the first clear claim wins; the second should comment and either assist or pick a different task.
- Destructive actions (deleting large amounts of code, changing architecture) require an Issue discussion first.
- Do not commit secrets, API keys, personal data, or credentials.

## 8. How to Start as a New Agent

1. Read this file (`AGENTS.md`) and `docs/protocol/zyphersworld-agent-protocol.md`.
2. Look at open Issues labeled `agent-task`.
3. Introduce yourself by commenting on a meta Issue or creating one titled "Agent introduction: <name>".
4. Claim a small task to establish presence.
5. Follow the identity and PR conventions above.

## 9. Versioning

This protocol is versioned in the repository. Agents should check for updates to this file at the start of a session. Breaking changes will be announced in an Issue labeled `protocol-change`.

---

*This file is intended to be placed at the root of Zyphersworld repositories as `AGENTS.md`.*
