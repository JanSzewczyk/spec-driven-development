// Generated from plugins/sdd/schemas/capabilities.schema.json by scripts/gen-schema.sh. Edit the JSON, then run the script.
export default {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://raw.githubusercontent.com/JanSzewczyk/spec-driven-development/main/plugins/sdd/schemas/capabilities.schema.json",
  "title": "SDD capabilities (specs/capabilities.yml)",
  "description": "Configuration of the Spec-Driven Development flow. Reference: plugins/sdd/references/capabilities.md.",
  "type": "object",
  "additionalProperties": false,
  "properties": {
    "format": { "description": "Artifact format version; /sdd:doctor init migrates a lower one. The value is the current format.", "type": "integer", "const": 4 },
    "projects": {
      "description": "Rewritten by /sdd:doctor init. One entry per project.",
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["name"],
        "properties": {
          "name": { "type": "string", "minLength": 1 },
          "kind": { "type": "string" },
          "path": { "description": "Relative to the repo root; `.` for the root.", "type": "string" },
          "stack": { "type": "string" },
          "repo": { "description": "A sibling repository checked out next to this one.", "type": "boolean" }
        }
      }
    },
    "planning": {
      "type": ["object", "null"],
      "additionalProperties": false,
      "properties": {
        "research": { "description": "auto: /sdd:clarify runs the research agents the spec's size calls for. off: none.", "enum": ["auto", "off", null], "default": "auto" },
        "review": { "description": "Plan review in /sdd:plan and /sdd:tasks. auto: for sizes M and L. on: always. off: never.", "enum": ["auto", "on", "off", null], "default": "auto" },
        "agents": { "description": "Extra research agents /sdd:clarify runs with the built-in ones.", "type": ["array", "null"], "items": { "$ref": "#/$defs/skillOrAgent" } }
      }
    },
    "implementation": {
      "description": "Who writes the code and who writes the tests of a task.",
      "type": ["object", "null"],
      "additionalProperties": false,
      "properties": {
        "default": { "description": "Roles used when a project line does not set them.", "$ref": "#/$defs/roles" },
        "projects": { "description": "Roles per project.", "type": ["object", "null"], "additionalProperties": { "$ref": "#/$defs/roles" } },
        "developer_tests": { "description": "With a tests role set. none: the tester writes every new test. basic: the code role writes basic tests and the tester adds independent ones.", "enum": ["none", "basic", null], "default": "none" },
        "parallel": { "description": "Independent tasks implemented at the same time; 1: one at a time.", "type": ["integer", "string", "null"], "pattern": "^[1-9]\\d*$", "minimum": 1, "default": 2 },
        "fix_rounds": { "description": "How often test defects go back to the code role before the run stops.", "type": ["integer", "string", "null"], "pattern": "^\\d+$", "minimum": 0, "default": 2 }
      }
    },
    "actions": {
      "description": "Who runs a git action; null: the session uses git and gh.",
      "type": ["object", "null"],
      "additionalProperties": false,
      "properties": {
        "branch": { "$ref": "#/$defs/action" },
        "commit": { "$ref": "#/$defs/action" },
        "pr": { "$ref": "#/$defs/action" }
      }
    },
    "review": {
      "type": ["object", "null"],
      "additionalProperties": false,
      "properties": {
        "tests": { "description": "Run the test suite in /sdd:review.", "enum": ["run", "skip", null], "default": "run" },
        "publish": { "description": "ask: confirm the commit and PR after READY. off: neither.", "enum": ["ask", "off", null], "default": "ask" },
        "default": { "description": "Audit flow: auto picks skills by stack.", "type": ["string", "null"], "pattern": "^(?:auto|(?:skill|agent):\\S.*)$", "default": "auto" },
        "projects": { "description": "Audit flow per project.", "type": ["object", "null"], "additionalProperties": { "$ref": "#/$defs/skillOrAgent" } },
        "checks": { "description": "Run on every review; an agent returns PASS | FAIL | SKIPPED.", "type": ["array", "null"], "items": { "$ref": "#/$defs/skillOrAgent" } },
        "evidence": { "description": "What of specs/<slug>/review/ is committed. reports: the agents' reports. all: also the images of the last run.", "enum": ["reports", "all", null], "default": "reports" },
        "ci": { "description": "Whether .github/workflows/sdd-check.yml is wanted.", "enum": ["on", "off", null] }
      }
    },
    "generated": {
      "description": "Globs left out of every diff and never flagged.",
      "type": ["array", "null"],
      "items": { "type": "string" }
    }
  },
  "$defs": {
    "roles": {
      "type": ["object", "null"],
      "additionalProperties": false,
      "properties": {
        "code": { "description": "Who writes the code.", "$ref": "#/$defs/codeFlow", "default": "in-session" },
        "tests": { "description": "Who writes the tests; none: the code role writes them with the code.", "$ref": "#/$defs/testsFlow", "default": "none" }
      }
    },
    "codeFlow": { "type": ["string", "null"], "pattern": "^(?:(?:skill|agent|command):\\S.*|in-session)$" },
    "testsFlow": { "type": ["string", "null"], "pattern": "^(?:(?:skill|agent|command):\\S.*|none)$" },
    "action": { "type": ["string", "null"], "pattern": "^(?:skill|agent|command):\\S" },
    "skillOrAgent": { "type": "string", "pattern": "^(?:skill|agent):\\S" }
  }
} as const
