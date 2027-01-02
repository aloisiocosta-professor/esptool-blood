import copy
import importlib.util
import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("reconcile", ROOT / "tools/ci-reconcile.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
OBS = json.loads((ROOT / "evidence/ci-reconcile/pr56-connector-observation.json").read_text())
INV = json.loads((ROOT / "evidence/ci-efficiency/inventory-current.json").read_text())
HEAD, BASE, CHECKOUT = OBS["head"], OBS["base"], OBS["checkout"]
TREE = "a96bf679f9b5313b0a9dcd65ba523a226dd4c341"
IDENTITY = {HEAD: {"tree": TREE, "parents": [BASE, "6442cac2819904b1762e22ffc65a584d157dfb82"]},
            BASE: {"tree": "23eea776e387c3b358cc70d16fa712f77a6091be", "parents": []},
            CHECKOUT: {"tree": TREE, "parents": [BASE, HEAD]}}

class ReconciliationTests(unittest.TestCase):
    def test_real_observation_stays_incomplete(self):
        result = m.reconcile(OBS, INV, IDENTITY)
        self.assertEqual(result["observed_workflows"], 18)
        self.assertEqual(result["observed_jobs"], 19)
        self.assertEqual(result["missing_workflows"], [".github/workflows/serial-recovery.yml"])
        self.assertFalse(result["merge_authorized"])
        self.assertFalse(result["actual_artifact_bytes_verified"])
        self.assertEqual(result["trust"], "offline-observation")

    def rejected(self, mutator):
        data = copy.deepcopy(OBS)
        mutator(data)
        with self.assertRaises(m.ReconciliationError):
            m.reconcile(data, INV, IDENTITY)

    def test_wrong_pr_identity(self):
        self.rejected(lambda d: d["pull_request"].update(head_sha="f"*40))
    def test_wrong_repository(self):
        self.rejected(lambda d: d.update(repository="another/project"))
    def test_duplicate_event(self):
        self.rejected(lambda d: d["events"].append(copy.deepcopy(d["events"][0])))
    def test_duplicate_run(self):
        self.rejected(lambda d: d["events"][0]["runs"].append(copy.deepcopy(d["events"][0]["runs"][0])))
    def test_wrong_artifact_identity(self):
        self.rejected(lambda d: d["events"][0]["runs"][0]["artifacts"][0]["workflow_run"].update(head_sha="f"*40))
    def test_wrong_checkout(self):
        self.rejected(lambda d: d["events"][0]["runs"][0]["jobs"][0].update(checkout_markers=["f"*40]))
    def test_mismatched_job_run(self):
        self.rejected(lambda d: d["events"][0]["runs"][0]["jobs"][0].update(run_id=1))
    def test_fake_assertion_no_trust_elevation(self):
        data = copy.deepcopy(OBS)
        data["source"] = "authenticated-trust-me"
        self.assertEqual(m.reconcile(data, INV, IDENTITY)["trust"], "offline-observation")
    def test_mismatched_tree(self):
        identity = copy.deepcopy(IDENTITY)
        identity[CHECKOUT]["tree"] = "f"*40
        with self.assertRaises(m.ReconciliationError):
            m.reconcile(OBS, INV, identity)
    def test_wrong_parent_order(self):
        identity = copy.deepcopy(IDENTITY)
        identity[CHECKOUT]["parents"].reverse()
        with self.assertRaises(m.ReconciliationError):
            m.reconcile(OBS, INV, identity)
    def test_failing_run_not_counted(self):
        data = copy.deepcopy(OBS)
        data["events"][0]["runs"][0]["conclusion"] = "cancelled"
        result = m.reconcile(data, INV, IDENTITY)
        self.assertIn(".github/workflows/webusb.yml", result["nonpassing_observations"])
        self.assertFalse(result["merge_authorized"])
    def test_missing_artifacts_not_passed(self):
        data = copy.deepcopy(OBS)
        data["events"][0]["runs"][0]["artifacts"] = []
        result = m.reconcile(data, INV, IDENTITY)
        self.assertIn(".github/workflows/webusb.yml", result["nonpassing_observations"])
        self.assertFalse(result["merge_authorized"])
    def test_duplicate_json(self):
        with self.assertRaises(m.ReconciliationError):
            m.strict_json('{"status":"failed","status":"passed"}')
    def test_log_parse_bound_and_no_secrets(self):
        log = "2027-01-01T00:00:00.000Z [command]/usr/bin/git log -1 --format=%H\n2027-01-01T00:00:01.000Z "+HEAD+"\nSECRET=abc"
        self.assertEqual(m.checkout_markers(log), [HEAD])
        self.assertEqual(m.checkout_markers(log.replace("--format=%H","--format=%T")), [])
