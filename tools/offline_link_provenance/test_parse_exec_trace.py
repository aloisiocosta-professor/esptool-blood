import unittest
from parse_exec_trace import parse_trace, MAX_BYTES, MAX_LINE, MAX_MATCHES


class TraceContract(unittest.TestCase):
    def test_native_success_deduplicated(self):
        line = b'123 execve("/usr/bin/ld.lld-19", ["l"...], 0x123 /* 5 vars */) = 0\n'
        self.assertEqual(parse_trace(line + line, "native"), ["/usr/bin/ld.lld-19"])

    def test_wasm_success(self):
        self.assertEqual(parse_trace(b'[pid 42] execve("/usr/bin/wasm-ld-19", ["w"...], 0x0 /* 0 vars */) = 0\n', "wasm"), ["/usr/bin/wasm-ld-19"])

    def test_failed_or_incomplete_not_counted(self):
        for raw in (b'123 execve("/usr/bin/ld", [], 0x0) = -1 ENOENT\n',
                    b'123 execve("/usr/bin/ld", [] <unfinished ...>\n',
                    b'123 execve("/usr/bin/clang-19", [], 0x0) = 0\n'):
            with self.subTest(raw=raw), self.assertRaises(ValueError):
                parse_trace(raw, "native")

    def test_reject_truncated_final_and_incomplete_after_good(self):
        good = b'123 execve("/usr/bin/ld.lld-19", [], 0x0) = 0\n'
        for raw in (good[:-1], good + b'124 execve("/usr/bin/ld.lld-19", []) <unfinished ...>\n',
                    good + b'124 execve("/usr/bin/ld.lld-19", [], 0x0) =\n'):
            with self.subTest(size=len(raw)), self.assertRaises(ValueError):
                parse_trace(raw, "native")

    def test_complete_failed_candidate_is_not_evidence(self):
        good = b'123 execve("/usr/bin/ld", [], 0x0) = 0\n'
        failed = b'123 execve("/usr/bin/ld.lld-19", [], 0x0) = -1 ENOENT (No such file or directory)\n'
        self.assertEqual(parse_trace(good + failed, "native"), ["/usr/bin/ld"])

    def test_invalid_limits_and_paths(self):
        for raw in (b"x" * (MAX_BYTES + 1), b"x" * (MAX_LINE + 1), b"\xff",
                    b'1 execve("/tmp/../usr/bin/ld", [], 0x0) = 0\n',
                    b'1 execve("ld", [], 0x0) = 0\n',
                    b'1 execve("/usr/bin/ld", [], 0x0) = 0\n' * (MAX_MATCHES + 1)):
            with self.subTest(size=len(raw)), self.assertRaises((ValueError, UnicodeError)):
                parse_trace(raw, "native")


if __name__ == "__main__":
    unittest.main()
