"""Stage A test contracts; no hosted execution or workflow modifications."""
import importlib.util
import json
import pathlib
import subprocess
import tempfile
import unittest

ROOT=pathlib.Path(__file__).resolve().parents[2]
SPEC=importlib.util.spec_from_file_location("ci_inventory",ROOT/"tools/ci-inventory.py")
ci=importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ci)

FIXTURE="""name: Synthetic
on:
  push:
    branches: [main, develop, 'feature/**']
  pull_request:
    branches: [main, develop]
jobs:
  protocol:
    runs-on: ubuntu-24.04
    steps:
      - name: Test
        run: blood test
  consumer:
    needs: protocol
    runs-on: ubuntu-24.04
    steps:
      - name: Verify download
        run: verify-download
"""
class InventoryTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=pathlib.Path(self.tmp.name)
        self.path=self.root/".github/workflows/ci.yml"
        self.path.parent.mkdir(parents=True)
        self.path.write_text(FIXTURE)
        self.expected=ci.inventory(self.root)
    def test_deterministic_and_on_key(self):
        self.assertEqual(self.expected,ci.inventory(self.root))
        self.assertEqual(self.expected["workflow_count"],1)
        self.assertEqual(self.expected["job_count"],2)
        self.assertEqual(self.expected["workflows"][0]["triggers"]["push"]["branches"],["main","develop","feature/**"])
    def test_removed_gate_file(self):
        self.path.unlink()
        with self.assertRaises(ci.ValidationError): ci.compare(self.expected,ci.inventory(self.root))
    def test_added_workflow_not_silent(self):
        self.path.with_name("extra.yml").write_text(FIXTURE)
        with self.assertRaises(ci.ValidationError): ci.compare(self.expected,ci.inventory(self.root))
    def test_changed_trigger(self):
        self.path.write_text(FIXTURE.replace("'feature/**'","'unused/**'"))
        with self.assertRaises(ci.ValidationError): ci.compare(self.expected,ci.inventory(self.root))
    def test_changed_command_and_removed_job(self):
        for changed in (FIXTURE.replace("blood test","echo skipped"), FIXTURE.split("  consumer:")[0]):
            self.path.write_text(changed)
            with self.assertRaises(ci.ValidationError): ci.compare(self.expected,ci.inventory(self.root))
    def test_duplicate_yaml_key(self):
        self.path.write_text(FIXTURE+"  protocol: {}\n")
        with self.assertRaises(ci.ValidationError): ci.inventory(self.root)
    def test_no_yaml_empty(self):
        self.path.unlink()
        with self.assertRaises(ci.ValidationError): ci.inventory(self.root)

    def proof(self):
        return {"event":"pull_request","head":"a"*40,"base":"b"*40,"checkout":"c"*40,"tree":"d"*40}
    def receipts(self):
        p=self.proof()
        return [{**p,"workflow":w["path"],"workflow_sha256":w["sha256"],"job":j["id"],"conclusion":"success"} for w in self.expected["workflows"] for j in w["jobs"]]
    def test_complete_receipts(self):
        self.assertEqual(ci.verify_receipts(self.expected,self.proof(),self.receipts()),2)
    def test_missing_consumer_not_green(self):
        with self.assertRaises(ci.ValidationError): ci.verify_receipts(self.expected,self.proof(),self.receipts()[:1])
    def test_stale_tree_wrong_event_and_nonpass(self):
        for key,value in (("tree","e"*40),("event","push"),("head","f"*40),("base","g"*40),("conclusion","skipped"),("conclusion","in_progress"),("workflow_sha256","wrong")):
            rows=self.receipts(); rows[0][key]=value
            with self.assertRaises(ci.ValidationError): ci.verify_receipts(self.expected,self.proof(),rows)
    def test_invalid_proof_structure_even_if_receipts_agree(self):
        for patch in ({"event":"workflow_dispatch"},{"head":"not-a-sha"},{"tree":"d"*39},{"base":None},{"event":"push"},{"checkout":None}):
            proof={**self.proof(),**patch}
            rows=[{**r,**patch} for r in self.receipts()]
            with self.subTest(patch=patch), self.assertRaises(ci.ValidationError):
                ci.verify_receipts(self.expected,proof,rows)
    def test_missing_proof_field(self):
        proof=self.proof(); del proof["tree"]
        with self.assertRaises(ci.ValidationError): ci.verify_receipts(self.expected,proof,self.receipts())
    def test_empty_or_inconsistent_inventory_not_green(self):
        for inventory in ({"schema":1,"workflow_count":0,"job_count":0,"workflows":[]},{**self.expected,"job_count":0},{**self.expected,"workflow_count":99}):
            with self.assertRaises(ci.ValidationError): ci.verify_receipts(inventory,self.proof(),[])
    def test_duplicate_json_keys_rejected(self):
        path=self.root/"duplicate.json"
        for value in ('{"head":"a","head":"b"}','{"jobs":[{"conclusion":"failure","conclusion":"success"}]}'):
            path.write_text(value)
            with self.assertRaises(ci.ValidationError): ci.load(path)
    def test_duplicate_or_unknown_receipt_not_green(self):
        rows=self.receipts()
        for extra in (rows[0],{**rows[0],"job":"unknown"}):
            with self.assertRaises(ci.ValidationError): ci.verify_receipts(self.expected,self.proof(),rows+[extra])
class CheckoutTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root=pathlib.Path(self.tmp.name)
        self.git("init","-b","main")
        self.git("config","user.name","CI fixture"); self.git("config","user.email","ci@example.invalid")
        self.commit("base","base")
        self.base=self.git("rev-parse","HEAD")
        self.git("checkout","-b","feature")
        self.commit("feature","feature")
        self.head=self.git("rev-parse","HEAD")
        self.git("checkout","main")
        self.commit("other","other")
        self.base=self.git("rev-parse","HEAD")
        self.git("merge","--no-ff","-m","merge","feature")
        self.checkout=self.git("rev-parse","HEAD")
        self.tree=self.git("rev-parse","HEAD^{tree}")
    def git(self,*args):
        return subprocess.run(["git","-C",str(self.root),*args],check=True,text=True,capture_output=True).stdout.strip()
    def commit(self,name,value):
        (self.root/name).write_text(value); self.git("add",name); self.git("commit","-m",name)
    def test_exact_pr_checkout(self):
        p=ci.prove_checkout(self.root,"pull_request",self.head,self.base,self.checkout,self.tree)
        self.assertEqual(p["tree"],self.tree)
    def test_wrong_merge_parent_or_tree(self):
        for h,b,c,t in ((self.base,self.head,self.checkout,self.tree),(self.head,self.base,self.checkout,"0"*40),(self.head,self.base,self.head,self.tree)):
            with self.assertRaises(ci.ValidationError): ci.prove_checkout(self.root,"pull_request",h,b,c,t)
    def test_push(self):
        p=ci.prove_checkout(self.root,"push",self.checkout,None,self.checkout,self.tree)
        self.assertIsNone(p["base"])
        with self.assertRaises(ci.ValidationError): ci.prove_checkout(self.root,"push",self.head,None,self.checkout,self.tree)
    def test_hidden_index_flags_rejected(self):
        for flag in ("assume-unchanged","skip-worktree"):
            with self.subTest(flag=flag):
                self.git("update-index","--"+flag,"base")
                (self.root/"base").write_text("changed")
                self.assertEqual(self.git("status","--porcelain","--untracked-files=no"),"")
                with self.assertRaises(ci.ValidationError):
                    ci.prove_checkout(self.root,"pull_request",self.head,self.base,self.checkout,self.tree)
                self.git("update-index","--no-"+flag,"base")
                self.git("restore","base")
    def test_github_event_identity(self):
        event=self.root/"event.json"
        event.write_text(json.dumps({"pull_request":{"head":{"sha":self.head},"base":{"sha":self.base}}}))
        p=ci.github_proof(self.root,"pull_request",self.checkout,event)
        self.assertEqual(p,ci.prove_checkout(self.root,"pull_request",self.head,self.base,self.checkout,self.tree))
        event.write_text(json.dumps({"after":self.checkout}))
        self.assertEqual(ci.github_proof(self.root,"push",self.checkout,event),ci.prove_checkout(self.root,"push",self.checkout,None,self.checkout,self.tree))
    def test_github_event_inconsistent_or_missing(self):
        event=self.root/"event.json"
        for payload in ({"after":self.head},{"after":None},{},{"pull_request":{"head":{"sha":self.head},"base":{"sha":self.base}}}):
            event.write_text(json.dumps(payload))
            with self.assertRaises(ci.ValidationError): ci.github_proof(self.root,"push",self.checkout,event)
        event.write_text(json.dumps({"pull_request":{"head":{"sha":self.base},"base":{"sha":self.head}}}))
        with self.assertRaises(ci.ValidationError): ci.github_proof(self.root,"pull_request",self.checkout,event)
        with self.assertRaises(ci.ValidationError): ci.github_proof(self.root,"workflow_dispatch",self.checkout,event)
    def test_dirty_checkout(self):
        (self.root/"base").write_text("changed")
        with self.assertRaises(ci.ValidationError): ci.prove_checkout(self.root,"pull_request",self.head,self.base,self.checkout,self.tree)
if __name__=="__main__": unittest.main()
