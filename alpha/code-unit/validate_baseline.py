"""Fail-closed loader for the pinned isolated code-unit baseline."""
import hashlib
import json
from pathlib import Path

MAX_BYTES = 65_536
EXPECTED_CASES = 17
BASELINE_SHA256 = "86e3b1fd24e215a6bc3349a92c33b20b7f32d280eb81da6bf7cd1195f310bcc3"
METADATA = {
    "schema": 1,
    "upstream": "a7d2f6ff48eafa1a51b13986d9ea4a975e565912",
    "path": "src/util.ts",
    "lines": [40, 46],
    "blob": "8b63a6e0534db27ee8ce8f92c31ea957e681e5b5",
    "execution": "V8 isolated tool runtime; source extracted from pinned GitHub file and only export and TypeScript string annotation removed; no unrelated code loaded",
    "oracle": "each UTF-16 code unit masked with 255",
}
CASE_KEYS = {"id", "input", "expected", "observed", "type", "pass"}


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("duplicate JSON key")
        result[key] = value
    return result


def _integer_array(values, limit):
    return isinstance(values, list) and all(
        type(value) is int and 0 <= value <= limit for value in values
    )


def validate_baseline(raw):
    """Check metadata, count, IDs and values; return validated cases."""
    if len(raw) > MAX_BYTES:
        raise ValueError("baseline size")
    baseline = json.loads(raw, object_pairs_hook=_unique_object)
    if not isinstance(baseline, dict) or set(baseline) != set(METADATA) | {"cases"}:
        raise ValueError("baseline fields")
    for key, expected in METADATA.items():
        value = baseline[key]
        # Equality alone accepts bool as int in Python.
        if type(value) is not type(expected) or value != expected:
            raise ValueError("baseline metadata: " + key)
    if not _integer_array(baseline["lines"], 65_535):
        raise ValueError("baseline lines")
    cases = baseline["cases"]
    if not isinstance(cases, list) or len(cases) != EXPECTED_CASES:
        raise ValueError("baseline case count")
    for case_id, case in enumerate(cases, 1):
        if (
            not isinstance(case, dict)
            or set(case) != CASE_KEYS
            or type(case["id"]) is not int
            or case["id"] != case_id
            or case["type"] != "[object Uint8Array]"
            or case["pass"] is not True
        ):
            raise ValueError("baseline case fields or ID")
        inputs = case["input"]
        if not _integer_array(inputs, 65_535):
            raise ValueError("baseline input code units")
        oracle = [value & 255 for value in inputs]
        for key in ("expected", "observed"):
            if not _integer_array(case[key], 255) or case[key] != oracle:
                raise ValueError("baseline case values: " + key)
    return cases


def load_baseline(path):
    with Path(path).open("rb") as stream:
        raw = stream.read(MAX_BYTES + 1)
    cases = validate_baseline(raw)
    if hashlib.sha256(raw).hexdigest() != BASELINE_SHA256:
        raise ValueError("baseline digest differs from recorded fixture")
    return cases
