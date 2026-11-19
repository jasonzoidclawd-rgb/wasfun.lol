"""push_data_commit.sh: a data publish survives the branch moving mid-run."""

import os
import subprocess
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent / "push_data_commit.sh"


def git(cwd, *args):
    return subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True, text=True).stdout.strip()


def write(repo, name, text):
    p = Path(repo) / name
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text)


class PushDataCommitTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.remote = root / "remote.git"
        subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(self.remote)], check=True)
        seed = root / "seed"
        git(root, "clone", "-q", str(self.remote), str(seed))
        for k, v in {"user.name": "t", "user.email": "t@t"}.items():
            git(seed, "config", k, v)
        write(seed, "src/app.ts", "v1\n")
        write(seed, "public/data/augments.json", "old\n")
        write(seed, "public/data/pbe-preview.json", "pbe-old\n")
        write(seed, "public/data/gone.json", "x\n")
        git(seed, "add", "-A")
        git(seed, "commit", "-q", "-m", "seed")
        git(seed, "push", "-q", "origin", "main")
        self.runner = root / "runner"
        git(root, "clone", "-q", "--depth", "1", str(self.remote), str(self.runner))
        self.other = root / "other"
        git(root, "clone", "-q", str(self.remote), str(self.other))
        for repo in (self.runner, self.other):
            for k, v in {"user.name": "t", "user.email": "t@t"}.items():
                git(repo, "config", k, v)

    def tearDown(self):
        self.tmp.cleanup()

    def stage_run(self):
        write(self.runner, "public/data/augments.json", "fresh\n")
        write(self.runner, "public/data/pbe-preview.json", "pbe-from-refresh\n")
        os.remove(self.runner / "public/data/gone.json")
        git(self.runner, "add", "-A", "public/data")

    def publish(self, *keep, overlap=None):
        self.green = Path(self.tmp.name) / "green"
        env = {**os.environ, "GITHUB_REF_NAME": "main", "GITHUB_ACTIONS": "true",
               "WASFUN_CI_GREEN_DIR": str(self.green)}
        if overlap:
            env["DATA_OVERLAP"] = overlap
        return subprocess.run(
            ["bash", str(SCRIPT), "data: auto-update", *keep],
            cwd=self.runner, env=env, capture_output=True, text=True,
        )

    def remote_file(self, name):
        try:
            return git(self.remote, "show", f"main:{name}")
        except subprocess.CalledProcessError:
            return None

    def test_pushes_directly_when_main_did_not_move(self):
        self.stage_run()
        result = self.publish()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.remote_file("public/data/augments.json"), "fresh")

    def test_records_the_pushed_data_commit_for_the_deploy(self):
        # deploy/mac-mini/deploy.sh ships a data commit once its parent is green.
        self.stage_run()
        write(self.other, "src/app.ts", "v2\n")
        git(self.other, "commit", "-q", "-am", "merge a PR")
        git(self.other, "push", "-q", "origin", "main")
        result = self.publish("public/data/pbe-preview.json")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        pushed = git(self.remote, "rev-parse", "main")
        self.assertEqual(sorted(p.name for p in self.green.iterdir()), [f"{pushed}.data"])

    def test_records_nothing_when_nothing_was_pushed(self):
        self.stage_run()
        write(self.other, "public/data/augments.json", "fresh\n")
        write(self.other, "public/data/pbe-preview.json", "pbe-from-refresh\n")
        os.remove(self.other / "public/data/gone.json")
        git(self.other, "add", "-A")
        git(self.other, "commit", "-q", "-m", "same data")
        git(self.other, "push", "-q", "origin", "main")
        result = self.publish()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertFalse(self.green.exists() and any(self.green.iterdir()))

    def test_rebuilds_on_moved_main_and_keeps_the_other_publishers_files(self):
        self.stage_run()
        # A PR merges code and the PBE publisher's file changes while the run works.
        write(self.other, "src/app.ts", "v2\n")
        write(self.other, "public/data/pbe-preview.json", "pbe-newer\n")
        git(self.other, "commit", "-q", "-am", "merge a PR")
        git(self.other, "push", "-q", "origin", "main")

        result = self.publish("public/data/pbe-preview.json")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("rebuilding the data commit", result.stdout)
        self.assertEqual(self.remote_file("src/app.ts"), "v2")
        self.assertEqual(self.remote_file("public/data/augments.json"), "fresh")
        self.assertEqual(self.remote_file("public/data/pbe-preview.json"), "pbe-newer")
        self.assertIsNone(self.remote_file("public/data/gone.json"))
        self.assertEqual(git(self.remote, "log", "-1", "--format=%s", "main"), "data: auto-update")

    def test_a_file_only_this_run_changed_takes_this_runs_copy_even_if_keep_theirs(self):
        self.stage_run()
        write(self.other, "src/app.ts", "v2\n")
        git(self.other, "commit", "-q", "-am", "merge a PR")
        git(self.other, "push", "-q", "origin", "main")

        result = self.publish("public/data/pbe-preview.json")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(self.remote_file("public/data/pbe-preview.json"), "pbe-from-refresh")

    def test_refuses_to_overwrite_an_output_the_branch_changed_meanwhile(self):
        # A PR fixes an exporter and commits its corrected output while the run works.
        self.stage_run()
        write(self.other, "src/app.ts", "fixed exporter\n")
        write(self.other, "public/data/augments.json", "corrected\n")
        git(self.other, "commit", "-q", "-am", "fix exporter and its output")
        git(self.other, "push", "-q", "origin", "main")

        result = self.publish("public/data/pbe-preview.json")
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn("public/data/augments.json", result.stdout)
        self.assertEqual(self.remote_file("public/data/augments.json"), "corrected")
        self.assertEqual(git(self.remote, "log", "-1", "--format=%s", "main"), "fix exporter and its output")

    def test_an_owning_publisher_keeps_its_copy_on_overlap(self):
        self.stage_run()
        write(self.other, "public/data/augments.json", "daily copy\n")
        git(self.other, "commit", "-q", "-am", "daily run")
        git(self.other, "push", "-q", "origin", "main")

        result = self.publish(overlap="ours")
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(self.remote_file("public/data/augments.json"), "fresh")

    def test_stops_quietly_when_main_already_holds_the_data(self):
        self.stage_run()
        write(self.other, "public/data/augments.json", "fresh\n")
        write(self.other, "public/data/pbe-preview.json", "pbe-from-refresh\n")
        os.remove(self.other / "public/data/gone.json")
        git(self.other, "add", "-A")
        git(self.other, "commit", "-q", "-m", "same data")
        git(self.other, "push", "-q", "origin", "main")

        result = self.publish()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Nothing left to publish", result.stdout)
        self.assertEqual(git(self.remote, "log", "-1", "--format=%s", "main"), "same data")


if __name__ == "__main__":
    unittest.main()
