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
INV = m.read_inventory(ROOT, OBS["head"])  # Pin the historical candidate, not changing future CI inventory.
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

class CollectorTests(unittest.TestCase):
    def make_get(self, mutate=lambda path, value: value):
        import urllib.parse
        routes = {}
        prefix = "repos/"+m.REPO
        routes[prefix] = {"id":m.REPO_ID,"full_name":m.REPO}
        routes[prefix+"/pulls/56"] = {"number":56,
            "head":{"sha":HEAD,"repo":{"id":m.REPO_ID,"full_name":m.REPO}},
            "base":{"sha":BASE,"repo":{"id":m.REPO_ID}}}
        for event_row in OBS["events"]:
            event = event_row["event"]
            raw_runs = []
            for run in event_row["runs"]:
                rid, wid = run["id"], run["workflow_id"]
                raw_runs.append({k:run[k] for k in ("id","name","workflow_id","status","conclusion")}
                                | {"head_sha":HEAD,"event":event,"repository":{"id":m.REPO_ID},"run_attempt":1})
                routes[prefix+"/actions/workflows/"+str(wid)] = {"id":wid,"name":run["name"],
                    "path":next(w["path"] for w in INV["workflows"] if w["name"]==run["name"])}
                jobs = [{**j,"run_attempt":1} for j in run["jobs"]]
                routes[prefix+"/actions/runs/"+str(rid)+"/jobs"] = {"total_count":len(jobs),"jobs":jobs}
                routes[prefix+"/actions/runs/"+str(rid)+"/artifacts"] = {
                    "total_count":len(run["artifacts"]),"artifacts":run["artifacts"]}
                for job in jobs:
                    routes[prefix+"/actions/jobs/"+str(job["id"])+"/logs"] = (
                        "[command]/usr/bin/git log -1 --format=%H\n"+job["checkout_markers"][0]+"\n")
            routes[prefix+"/actions/runs#"+event] = {"total_count":len(raw_runs),"workflow_runs":raw_runs}
        def getter(path):
            url=urllib.parse.urlsplit(path)
            key=url.path
            params=urllib.parse.parse_qs(url.query)
            if key.endswith("/actions/runs"):
                self.assertEqual(params["head_sha"], [HEAD])
                key += "#"+params["event"][0]
            value=mutate(path,copy.deepcopy(routes[key]))
            return value if isinstance(value,str) else json.dumps(value)
        return getter

    def test_live_api_projection_fixture(self):
        observed = m.collect(HEAD, BASE, CHECKOUT, 56, self.make_get())
        result = m.reconcile(observed, INV, IDENTITY)
        self.assertEqual(result["observed_workflows"],18)
        self.assertEqual(result["trust"],"offline-observation")

    def test_wrong_raw_api_run_event(self):
        def mutate(path,value):
            if "/actions/runs?" in path:
                value["workflow_runs"][0]["event"]="schedule"
            return value
        with self.assertRaises(m.ReconciliationError):
            m.collect(HEAD,BASE,CHECKOUT,56,self.make_get(mutate))

    def test_wrong_raw_api_attempt(self):
        def mutate(path,value):
            if "/jobs?" in path:
                value["jobs"][0]["run_attempt"]=2
            return value
        with self.assertRaises(m.ReconciliationError):
            m.collect(HEAD,BASE,CHECKOUT,56,self.make_get(mutate))

    def test_wrong_raw_workflow_path(self):
        def mutate(path,value):
            if "/actions/workflows/" in path:
                value["path"]=".github/workflows/spoof.yml"
            return value
        observed = m.collect(HEAD,BASE,CHECKOUT,56,self.make_get(mutate))
        with self.assertRaises(m.ReconciliationError):
            m.reconcile(observed,INV,IDENTITY)

    def test_paginated_truncation_fails(self):
        def getter(path):
            if path.endswith("&page=1"):
                return json.dumps({"total_count":3,"jobs":[{"id":1}]})
            return json.dumps({"total_count":3,"jobs":[]})
        with self.assertRaises(m.ReconciliationError):
            m.paged(getter,"test","jobs")

    def test_paginated_count_change_fails(self):
        def getter(path):
            n=2 if path.endswith("&page=1") else 3
            return json.dumps({"total_count":n,"jobs":[{"id":1}]})
        with self.assertRaises(m.ReconciliationError):
            m.paged(getter,"test","jobs")
