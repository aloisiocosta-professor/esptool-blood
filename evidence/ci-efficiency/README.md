# Issue #55 — CI efficiency, Stage A offline inventory

## Exact observed baseline

Develop commit `1f5fc71efd282759cacb956157d656d6211f4a39`, tree `ab351ff23748d617ed363e83bfc52ae0c457479e` after PR #53. Seventeen workflow files, 18 jobs (package producer and fresh download consumer are separate jobs), 184 steps, six path-filtered workflows. All 17 workflows retain feature-push and PR triggers. No gate, trigger, permission, protection rule, command, or cancellation behavior is modified by this WIP. Inventory records source hashes, triggers and job/step identifiers/configuration hashes, not runtime secret values/workflow logs.

The prior empirical query recorded in #55 counted 146 feature-push, 128 PR and 141 postmerge workflow invocations for the then-existing 19 merged candidates, with 124 push/PR workflow-name overlaps. These are historical counts, not runner minutes or proof of identical tested trees; new workflows change the denominator.

## Reproduction

Use local Python 3.12 and PyYAML 6.0.3. No hosted run is initiated.

```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests/ci_efficiency -v
python3 tools/ci-inventory.py record > /tmp/inventory.json
python3 tools/ci-inventory.py verify --expected evidence/ci-efficiency/inventory.json
```

RED recorded an absent implementation (module import failed; local paths normalized to `$CHECKOUT` and `$PYTHON_STDLIB` only). GREEN 15/15 tests, including deleted/added workflow, changed trigger, changed command/removed job, duplicate YAML keys, missing consumer, duplicate/stale/wrong-event/failed receipt, exact synthetic PR parent ordering, wrong tree, dirty tracked checkout and exact push identity. The inventory snapshot SHA-256 is `f6dc9f26af38ee12b144941dd8ba2e5e88e87fa121f920f1850847c0e387dad9`. The fixture receipts are fabricated test inputs, not reported GitHub outcomes.

## Stage A contract and limits

- Use a **trusted baseline file from outside the candidate branch** to verify change/omission; regenerating the expected inventory from the same candidate is not an independent gate. Any changed workflow, including comments, needs review and a new accepted snapshot. Unknown workflows fail closed; unsupported YAML structures are refused. This is a hash inventory of the actual current format, not a general GitHub Actions interpreter or security scanner.
- `prove --event pull_request --head H --base B --checkout C --tree T` requires actual checkout C and tree T, exact merge parents [B,H] and clean tracked files. `prove --event push --head H --checkout H --tree T` requires exact checkout/head and null base. Values must come from independently observed GitHub event/checkout evidence, not arbitrary assertions by the candidate. This binds local identity, not proof of authentic GitHub execution; untracked files are intentionally outside the local identity test and any future CI harness must start isolated and record inputs. SHA-1 here reflects Git commit/tree identifiers, SHA-256 workflow bytes.
- `receipts --expected trusted.json --proof proof.json --receipts receipts.json` is an **offline complete-set contract**: every inventoried job (including separate package consumer) must appear exactly once, exact event/head/base/checkout/tree and workflow SHA-256, conclusion success. Missing, duplicate, unknown, cancelled, skipped or non-success records block. It deliberately does not infer applicability from path filters; the current workflow fleet may not produce a complete receipt set for a docs-only PR. Existing integration policy is not replaced, and there is no new required check. Receipts are not authenticated by this prototype; actual GitHub API reconciliation, per-job provenance, exact source/fetched artifact hashes and trusted control-plane verification remain future work.
- Fixture tests and local deterministic source inventory pass; no hosted candidate proof, no proven parity of aggregate runners, no runner-minute savings, no trigger optimization, no cancellation, no release.

## Stage B proposal — not implemented

1. Freeze independently accepted workflow inventory, exact check names/job IDs, source/hash, scripts, inputs/artifacts and gate ownership. Record real rulesets separately; keep required `protocol` check and fresh package download/consumer.
2. Add optional isolated pilot with unfiltered PR execution for all inventoried gates. Compare exact tested checkout tree and fixture/provenance outputs with existing workflows. Ensure gates cannot be marked complete from only metadata, unknown new workflow fails closed, and package download consumer still executes in its own fresh job. Never treat path-filter omission as passed.
3. Run pilot on representative docs-only, narrow code, cross-cutting code and new-workflow candidates; collect counts, duration, failures/cancellations, artifacts. Include missing-job, wrong SHA, mismatch, stale run, failed/cancelled and superseded candidate controls. Preserve historical failures.
4. Only after exact hosted equivalence and independent review/authorization, propose a separate PR for trigger consolidation (remove redundant feature-push runs only where unfiltered exact PR covers the same gates; retain main/develop postmerge and package consumer). Prefer event-separated concurrency for superseded feature/PR runs, never cancel protected/main/develop exact current gate or a distinct candidate. No protection/ruleset change or bypass. Roll back if equivalent checks or artifacts fail. Compare measured runner usage before claiming savings.

No new PR, no workflow change or publication; Stage A only.

## Independent review correction (Stage A, still offline)

The independent reviewer found P1: Git `assume-unchanged` and `skip-worktree` could conceal changed tracked bytes from porcelain status. RED reproduces both with a modified tracked file and an empty status; P2 reproduces vacuous empty inventory + empty receipts, malformed proof/unsupported events/SHAs, missing proof field and duplicate JSON keys. RED 20 tests, 10 failure subcases and one error (missing field). Paths normalized as before; original RED and GREEN retained separately. GREEN 20/20. `prove` refuses any non-normal `git ls-files -v -z` index entry before checking cleanliness. It does not mutate the index. Offline receipt verifier requires a nonempty inventory with consistent workflow/job counts, distinct job records and SHA-256 workflow hashes, strict event identity/SHAs/base relation, exact proof fields and unique JSON mapping keys; invalid or duplicate receipt structure fails closed. This closes the observed flags and structural defects, not authenticity or all potential local tampering: isolated trusted checkout/runner and API evidence still required. No workflow or policy changes, no hosted claim.

## Stage A integration candidate after PR #54

Observed develop `0f5276cd13601edc40cf15514ce220922ce21388`, tree `23eea776e387c3b358cc70d16fa712f77a6091be`: 18 workflows (including baud); stale historical snapshot refused with added baud workflow. The new dedicated `ci-inventory.yml` brings the proposed fleet to 19 workflows, 20 jobs, 196 steps, 7 push path-filtered workflows. Existing 18 YAML files unchanged. Current candidate inventory `inventory-current.json` SHA256 `c9a3cd85cedb4036063512f066b527365eeec7ffad08507335bc8b7bfbc8c946`; historical `inventory.json` stays intact. Stage A event harness RED two missing-function errors, GREEN 22/22 (includes actual local synthetic Git merge parents and push identity, mismatched/missing event claims). No runner-minute savings or existing trigger consolidation.

For every subsequent PR that adds, removes or edits any workflow file, regenerate and verify **inventory-current.json in that same PR**:

```sh
python3 tools/ci-inventory.py record > evidence/ci-efficiency/inventory-current.json
python3 tools/ci-inventory.py verify --expected evidence/ci-efficiency/inventory-current.json
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests/ci_efficiency -v
```

The dedicated workflow intentionally runs both feature push and PR, plus develop/main postmerge; tests candidate-local inventory self-consistency and local checkout identity against supplied GitHub event head/base and GITHUB_SHA. The checkout tree is derived locally, **not an independently trusted API receipt**. It uploads the proof, inventory verification, inventory and tests, never uses write credentials or assumes a complete gate set from that output. It does not alter required checks or authenticate the producer: compare the candidate workflow/snapshot against independently fetched accepted base and inspect each deliberate difference during review. A malicious candidate could modify both its workflow and snapshot, so candidate-local success is not equivalent to trusted gate coverage. Stage B must independently reconcile hosted job/run metadata, artifact provenance and expected checkout tree, preserving package consumer and all current gates. No workflow consolidation or cancellation in Stage A.
