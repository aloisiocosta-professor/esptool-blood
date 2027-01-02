"""Independent synthetic contract, before implementation of qualification helper."""
import hashlib
import unittest
import qualify

class ReceiptContract(unittest.TestCase):
    def setUp(self):
        self.blob=b"synthetic generic archive bytes"
        self.commit="1"*40
        self.tree="2"*40
        self.sha=hashlib.sha256(self.blob).hexdigest()
        self.receipt={"commit":self.commit,"tree":self.tree,"sha256":self.sha,"size":len(self.blob)}

    def test_exact_receipt_accepted(self):
        qualify.check_identity(self.receipt,self.commit,self.tree,self.sha,len(self.blob))

    def test_reject_wrong_identity(self):
        for name, value in (("commit","3"*40),("tree","3"*40),("sha256","3"*64),("size",0),("size",True),("extra",1)):
            with self.subTest(field=name), self.assertRaises(ValueError):
                qualify.check_identity(dict(self.receipt,**{name:value}),self.commit,self.tree,self.sha,len(self.blob))

    def test_reject_incomplete_receipt(self):
        for name in self.receipt:
            with self.subTest(field=name), self.assertRaises(ValueError):
                qualify.check_identity({k:v for k,v in self.receipt.items() if k!=name},self.commit,self.tree,self.sha,len(self.blob))

if __name__=="__main__":
    unittest.main()
