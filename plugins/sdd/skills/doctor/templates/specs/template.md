# Feature: {{feature_title}}

**Branch:** {{type}}/{{feature_slug}}
**Status:** draft  <!-- draft → clarified → planned → in-progress → done; each /sdd command advances it -->
**Type:** {{type}}  <!-- feat | fix | chore | refactor | docs -->
**Size:**  <!-- S | M | L: set by /sdd:clarify; how much research and plan review the feature gets -->
**Owner:** {{author}}
**Created:** {{date}}

---

## Summary (business)

<!-- What problem are we solving and for whom. DO NOT write HOW. -->

## User stories

- As a **<role>**, I want **<what>**, so that **<why>**.

## Functional requirements

- [ ] FR1: ...
- [ ] FR2: ...

## Acceptance criteria

<!-- Concrete, measurable. Each AC says how it is verified: a test, or manual steps. Ids are stable: never renumber or reuse one. -->

- [ ] AC1: given input X → produces output Y — verified by <test | manual steps>
- [ ] AC2: ...

## Edge cases

<!-- What if: no network, race condition, invalid input, concurrent users, ... -->

- ?

## Non-goals (out of scope)

<!-- What this feature does NOT do. Protects against scope creep. -->

- ...

## Decisions

<!-- What was decided while clarifying, with the reason and who decided (user, or the code at a path). -->

- ...

## Open questions

<!-- The /sdd:clarify phase fills these in. The owner answers them BEFORE /sdd:plan. -->

- ?

## Dependencies & prerequisites

<!-- What must be ready beforehand (other features, env vars, infra). -->

- ...

## Notes

<!-- Links: designs, API specs, ADRs -->
