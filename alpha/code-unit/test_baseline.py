"""Regression tests for baseline integrity, not an API or device test."""
import copy
import io
import json
from pathlib import Path
import unittest
from unittest.mock import patch

from validate_baseline import load_baseline, validate_baseline, MAX_BYTES


class BaselineIntegrityTests(unittest.TestCase):
    def setUp(self):
        self.raw = Path(__file__).with_name("baseline.json").read_bytes()
        self.baseline = json.loads(self.raw)

    def reject(self, mutate):
        baseline = copy.deepcopy(self.baseline)
        mutate(baseline)
        with self.assertRaises(ValueError):
            validate_baseline(json.dumps(baseline).encode())

    def test_original(self):
        self.assertEqual(len(validate_baseline(self.raw)), 17)

    def test_empty_missing_and_extra_cases(self):
        for cases in ([], self.baseline["cases"][:-1], self.baseline["cases"] + [self.baseline["cases"][0]]):
            with self.subTest(count=len(cases)):
                self.reject(lambda baseline: baseline.update(cases=cases))

    def test_duplicate_and_boolean_ids(self):
        for case_id in (1, True, 0, "2"):
            with self.subTest(case_id=case_id):
                self.reject(lambda baseline: baseline["cases"][1].update(id=case_id))

    def test_schema_fields_and_provenance(self):
        for change in (
            {"schema": 2}, {"schema": True}, {"upstream": "unknown"},
            {"lines": [40.0, 46]}, {"unexpected": True},
        ):
            with self.subTest(change=change):
                self.reject(lambda baseline: baseline.update(change))
        self.reject(lambda baseline: baseline.pop("oracle"))

    def test_incorrect_values_types_and_pass(self):
        for change in (
            {"expected": [64]}, {"observed": [64]}, {"input": [65_536], "expected": [0], "observed": [0]},
            {"input": [-1], "expected": [255], "observed": [255]},
            {"input": [True], "expected": [1], "observed": [1]},
            {"expected": [65.0]}, {"type": "[object Array]"}, {"pass": False}, {"unknown": 1},
        ):
            with self.subTest(change=change):
                self.reject(lambda baseline: baseline["cases"][1].update(change))

    def test_recorded_bytes_not_only_schema(self):
        with patch.object(Path, "open", return_value=io.BytesIO(self.raw)):
            self.assertEqual(len(load_baseline("baseline.json")), 17)
        self.baseline["cases"][1].update(input=[66], expected=[66], observed=[66])
        altered = json.dumps(self.baseline).encode()
        self.assertEqual(len(validate_baseline(altered)), 17)
        with patch.object(Path, "open", return_value=io.BytesIO(altered)):
            with self.assertRaises(ValueError):
                load_baseline("baseline.json")

    def test_duplicate_json_key_and_size(self):
        raw = self.raw.replace(b'"schema": 1', b'"schema": 1, "schema": 1', 1)
        with self.assertRaises(ValueError):
            validate_baseline(raw)
        with self.assertRaises(ValueError):
            validate_baseline(self.raw + b" " * MAX_BYTES)


if __name__ == "__main__":
    unittest.main()
