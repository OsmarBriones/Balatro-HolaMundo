---
name: paws-analyze
description: >-
  Analyzes one request before it becomes work: what it asks, what it touches, effort and risks, and the business questions that are still open. It has two modes: an order the person gave (paws-plan calls it before writing the phase or task) and a pending item (paws-process-pending calls it). Use when the user asks
  "es factible esto", "analiza esto", "qué implica esto", "is this feasible", "analyze this", "what would this involve". Not for going through the pending list (paws-process-pending) and not for writing the plan (paws-plan).
---

# paws-analyze

Spec: `.paws/core/DEFINITION.md` section 8. It analyzes **one** request and hands the result back. It never writes `PLAN.md`, `PENDING.md` or `BLOCKS.md`, and it touches no git branch: the caller does that.

**Analyze, in both modes** (research when needed, files in `docs/research/`):
- What the request asks for, in the person's words; the problem it solves and whether there is a better way.
- What it touches (modules, data, tests), the effort and the risks.
- What is still unclear for the **business** (what the person expects to see, who it affects, what must not change). Ask only those questions, in plain words, a few at a time. Technical doubts are not asked of a person who is not technical.
  `[technical]` Choosing between technical alternatives follows `RULES.md`, Who decides.
- Write a decision record (`.paws/core/templates/decision.md`, `Kind: analysis`) only when there were real alternatives or the change affects how the project works. A record or a research file is written only on the branch of the phase or task it belongs to (for an order, after `paws-plan` has created it), or on the records branch of `paws-process-pending` for an item; never on the base branch or on another phase's branch. A question asked on its own ("is this feasible?") is answered in the conversation and writes nothing.

**Order mode** (the person gave an order: "hazlo", "arregla...", "implement this"). The order stands: do not ask whether to start, and never refuse or change it.
The analysis is always done; when nothing is unclear it is short and asks nothing. Return one **note** of at most five lines to `paws-plan`: what was understood, what was agreed, what stays out. When the analysis finds the request is much larger than it looked, or hides a risk, say it with the options (split it into phases, start with a part) and let the person choose; their answer is the order.

**Item mode** (a pending item, from `paws-process-pending`). Recommend one verdict in terms of the product, cost and risk, with no jargon: `do`, `do differently`, `defer` or `drop`. The person decides; the caller records it.

Then hand back: the note (order) or the verdict and what it needs (item). When the person only asked a question, give the analysis and then ask whether they want it done now (an order: `paws-plan` writes it, without analyzing it again) or noted for later (a pending `idea` through `paws-plan`).
