import importlib.util, io, json, hashlib, tempfile, unittest, zipfile, pathlib
MODULE = pathlib.Path(__file__).parents[2] / "tools" / "ci-artifact-probe.py"
spec = importlib.util.spec_from_file_location("probe", MODULE)
p = importlib.util.module_from_spec(spec); spec.loader.exec_module(p)
A = "a"*40; B = "b"*40; C = "c"*40; T = "d"*40
def jd(x): return (json.dumps(x, sort_keys=True)+"\n").encode()
def member_fixture():
    return {"checkout-proof.json":jd({"base":B,"checkout":C,"event":"pull_request","head":A,"tree":T}),
            "inventory.json":jd({"workflow_count":1,"job_count":1,"workflows":[{"name":"X","path":".github/workflows/x.yml","triggers":{"pull_request":{"branches":["develop"],"paths":["docs/**"]}}}]}),
            "inventory-verification.json":jd({"workflow_count":1,"job_count":1,"status":"inventory-match"}),
            "fixture-tests.log":b"OK\n","reconcile-tests.log":b"OK\n","reconcile-hashes.log":b"hash: OK\n",
            "reconcile-report.json":jd({"merge_authorized":False,"trust":"offline-observation"})}
def bundle(members, extra=None):
    f=io.BytesIO()
    with zipfile.ZipFile(f,"w") as z:
        for name,data in members.items(): z.writestr(name,data)
        if extra: z.writestr(*extra)
    return f.getvalue()
def metadata(raw): return {"id":1,"expired":False,"size_in_bytes":len(raw),"digest":"sha256:"+hashlib.sha256(raw).hexdigest(),"workflow_run":{"id":2,"head_sha":A}}
def verify(raw,members=None,meta=None,parents=(B,A)):
    m=members or member_fixture()
    return p.verify_bytes(raw,meta or metadata(raw),{"base":B,"checkout":C,"event":"pull_request","head":A,"tree":T},m["inventory.json"],m["reconcile-report.json"],parents,T)
class Tests(unittest.TestCase):
    def test_valid(self):
        raw=bundle(member_fixture()); self.assertFalse(verify(raw)["merge_authorized"]); self.assertTrue(verify(raw)["bytes_verified"])
    def test_digest(self):
        raw=bundle(member_fixture()); m=metadata(raw); m["digest"]="sha256:"+"0"*64
        with self.assertRaises(ValueError):verify(raw,meta=m)
    def test_wrong_size(self):
        raw=bundle(member_fixture()); m=metadata(raw); m["size_in_bytes"]+=1
        with self.assertRaises(ValueError):verify(raw,meta=m)
    def test_expired(self):
        raw=bundle(member_fixture()); m=metadata(raw); m["expired"]=True
        with self.assertRaises(ValueError):verify(raw,meta=m)
    def test_wrong_head(self):
        raw=bundle(member_fixture()); m=metadata(raw); m["workflow_run"]["head_sha"]=B
        with self.assertRaises(ValueError):verify(raw,meta=m)
    def test_unexpected_member(self):
        with self.assertRaises(ValueError):verify(bundle(member_fixture(),("../extra",b"x")))
    def test_duplicate_member(self):
        with self.assertRaises(ValueError):verify(bundle(member_fixture(),("inventory.json",b"x")))
    def test_forged_proof(self):
        m=member_fixture(); m["checkout-proof.json"]=jd({"base":B,"checkout":C,"event":"pull_request","head":A,"tree":"e"*40})
        with self.assertRaises(ValueError):verify(bundle(m))
    def test_wrong_parents(self):
        with self.assertRaises(ValueError):verify(bundle(member_fixture()),parents=(A,B))
    def test_current_inventory(self):
        m=member_fixture(); m["inventory.json"]=b"{}"
        with self.assertRaises(ValueError):verify(bundle(m))
    def test_historical_report(self):
        m=member_fixture(); m["reconcile-report.json"]=jd({"merge_authorized":True,"trust":"authenticated"})
        with self.assertRaises(ValueError):verify(bundle(m))
    def test_path_labels(self):
        w=json.loads(member_fixture()["inventory.json"])["workflows"]
        x=p.pr_paths(w,"develop",["docs/nested/x.md"],["X"]); self.assertEqual(x["workflows"][0]["classification"],"observed-expected")
        y=p.pr_paths(w,"develop",["src/x"],[]); self.assertEqual(y["workflows"][0]["classification"],"path-filter-consistent-absence")
    def test_unobserved_and_unsupported(self):
        w=json.loads(member_fixture()["inventory.json"])["workflows"]
        self.assertEqual(p.pr_paths(w,"develop",["docs/x"],[])["workflows"][0]["classification"],"expected-not-observed")
        w[0]["triggers"]["pull_request"]["paths"]=["!docs/x"]
        self.assertEqual(p.pr_paths(w,"develop",["docs/x"],[])["workflows"][0]["classification"],"unclassified-filter")
    def test_300_limit(self):
        w=json.loads(member_fixture()["inventory.json"])["workflows"]
        self.assertEqual(p.pr_paths(w,"develop",[str(i) for i in range(300)],[])["workflows"][0]["classification"],"unclassified-file-list-limit")
if __name__=="__main__":unittest.main()
