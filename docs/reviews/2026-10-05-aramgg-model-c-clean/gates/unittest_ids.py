"""unittest as `python -m unittest` runs it, then one line per test: `TEST-ID <outcome> <id>`.

    python unittest_ids.py --discover PATTERN     # python -m unittest discover -p PATTERN, from the current directory
    python unittest_ids.py NAME [NAME ...]        # python -m unittest NAME ...

outcome: ok, skip, xfail, fail, error or xpass; a test with a failing subtest is fail (error if it raised). The exit
status is unittest's: 0 only when every test passed. scripts/verify_aramgg_present.py compares these ids between the
base and the head.
"""
import os
import sys
import unittest

WORST = ("error", "fail", "xpass", "ok", "xfail", "skip")
OUTCOMES: dict = {}


class Result(unittest.TextTestResult):
    def note(self, test, outcome):
        OUTCOMES.setdefault(test.id(), set()).add(outcome)

    def addSuccess(self, test):
        super().addSuccess(test)
        self.note(test, "ok")

    def addFailure(self, test, err):
        super().addFailure(test, err)
        self.note(test, "fail")

    def addError(self, test, err):
        super().addError(test, err)
        self.note(test, "error")

    def addSkip(self, test, reason):
        super().addSkip(test, reason)
        self.note(test, "skip")

    def addExpectedFailure(self, test, err):
        super().addExpectedFailure(test, err)
        self.note(test, "xfail")

    def addUnexpectedSuccess(self, test):
        super().addUnexpectedSuccess(test)
        self.note(test, "xpass")

    def addSubTest(self, test, subtest, err):
        super().addSubTest(test, subtest, err)
        if err is not None:
            self.note(test, "fail" if issubclass(err[0], test.failureException) else "error")


def main() -> int:
    sys.path.insert(0, os.getcwd())
    args = sys.argv[1:]
    loader = unittest.defaultTestLoader
    suite = loader.discover(".", pattern=args[1]) if args[:1] == ["--discover"] else loader.loadTestsFromNames(args)
    result = unittest.TextTestRunner(verbosity=2, resultclass=Result).run(suite)
    sys.stderr.flush()
    for tid in sorted(OUTCOMES):
        print(f"TEST-ID {next(o for o in WORST if o in OUTCOMES[tid])} {tid}")
    return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main())
