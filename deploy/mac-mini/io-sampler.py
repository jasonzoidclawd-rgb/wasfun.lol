#!/usr/bin/env python3
"""Who writes to the Mac mini's SSD? A read-only sampler.

    sudo python3 deploy/mac-mini/io-sampler.py --duration 86400 &

Every few seconds it reads each process's cumulative disk writes (macOS:
proc_pid_rusage ri_diskio_byteswritten; Linux, for the tests: /proc/<pid>/io
write_bytes), adds up what grew since the last look, and groups the totals by
user and command. Every ten minutes it rewrites report.json and report.txt in
the output folder. It never writes anywhere else and changes nothing.

Why: the Mini wrote about 592 GB a day (7.59 TB in 12.8 days, 2026-11-15) and only
about half could be attributed, because per-process counters of other users need
root. Run this as root once before and once after the build changes to see
which processes the saving came from.

Limits, stated in the report: a process that starts and exits between two looks
loses the writes it made after the last look, so the per-process totals are a
lower bound. The system section (swap-outs, page-outs, SMART data units) has no
such gap and is the number to compare before and after.
"""
from __future__ import annotations

import argparse
import ctypes
import json
import os
import re
import subprocess
import sys
import time
from collections import defaultdict
from pathlib import Path

DARWIN = sys.platform == "darwin"


class RusageInfoV2(ctypes.Structure):
    # struct rusage_info_v2 from <sys/resource.h>
    _fields_ = [
        ("ri_uuid", ctypes.c_uint8 * 16),
        ("ri_user_time", ctypes.c_uint64),
        ("ri_system_time", ctypes.c_uint64),
        ("ri_pkg_idle_wkups", ctypes.c_uint64),
        ("ri_interrupt_wkups", ctypes.c_uint64),
        ("ri_pageins", ctypes.c_uint64),
        ("ri_wired_size", ctypes.c_uint64),
        ("ri_resident_size", ctypes.c_uint64),
        ("ri_phys_footprint", ctypes.c_uint64),
        ("ri_proc_start_abstime", ctypes.c_uint64),
        ("ri_proc_exit_abstime", ctypes.c_uint64),
        ("ri_child_user_time", ctypes.c_uint64),
        ("ri_child_system_time", ctypes.c_uint64),
        ("ri_child_pkg_idle_wkups", ctypes.c_uint64),
        ("ri_child_interrupt_wkups", ctypes.c_uint64),
        ("ri_child_pageins", ctypes.c_uint64),
        ("ri_child_elapsed_abstime", ctypes.c_uint64),
        ("ri_diskio_bytesread", ctypes.c_uint64),
        ("ri_diskio_byteswritten", ctypes.c_uint64),
    ]


def _libproc():
    lib = ctypes.CDLL("/usr/lib/libproc.dylib", use_errno=True)
    lib.proc_pid_rusage.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_void_p]
    lib.proc_pid_rusage.restype = ctypes.c_int
    return lib


RUNTIMES = {"python", "python3", "node", "npm", "bash", "sh", "zsh", "ruby", "perl", "tar", "cp", "rsync"}


def describe(name: str, args: str) -> str:
    """The command name, plus what a runtime was asked to run ("python3 update_x.py"),
    so one busy `python3` is not every script the Mini runs. Only a file name, never
    a path or an argument value."""
    if name.lower() not in RUNTIMES:
        return name
    tokens = args.split()[1:]
    for index, token in enumerate(tokens):
        if token in ("-c", "-e"):
            return f"{name} {token}"  # inline code: never record it
        if token == "-m" and index + 1 < len(tokens):
            return f"{name} -m {tokens[index + 1].split('.')[0][:40]}"
        if token.startswith("-"):
            continue
        base = os.path.basename(token)
        if re.fullmatch(r"[\w.+-]{1,60}", base) and not base.isdigit():
            return f"{name} {base}"
    return name


def process_list() -> list[tuple[int, str, str]]:
    """(pid, user, command name) for every process."""
    out = subprocess.run(
        ["ps", "-axo", "pid=,user=,comm="], capture_output=True, text=True, check=False
    ).stdout
    argv = subprocess.run(
        ["ps", "-axo", "pid=,args="], capture_output=True, text=True, check=False
    ).stdout
    args_of: dict[int, str] = {}
    for line in argv.splitlines():
        parts = line.split(None, 1)
        if len(parts) == 2 and parts[0].isdigit():
            args_of[int(parts[0])] = parts[1]
    rows = []
    for line in out.splitlines():
        parts = line.split(None, 2)
        if len(parts) == 3 and parts[0].isdigit():
            pid = int(parts[0])
            name = os.path.basename(parts[2].strip())
            rows.append((pid, parts[1], describe(name, args_of.get(pid, ""))))
    return rows


def read_writes_darwin(lib, pid: int) -> tuple[int, int] | None:
    info = RusageInfoV2()
    if lib.proc_pid_rusage(pid, 2, ctypes.byref(info)) != 0:
        return None
    return info.ri_proc_start_abstime, info.ri_diskio_byteswritten


def read_writes_linux(_lib, pid: int) -> tuple[int, int] | None:
    try:
        written = None
        for line in Path(f"/proc/{pid}/io").read_text().splitlines():
            if line.startswith("write_bytes:"):
                written = int(line.split()[1])
        stat = Path(f"/proc/{pid}/stat").read_text()
        start = int(stat.rsplit(")", 1)[1].split()[19])
    except (OSError, ValueError, IndexError):
        return None
    return (start, written) if written is not None else None


class Tally:
    """Adds up the growth of each process's cumulative write counter."""

    def __init__(self) -> None:
        self.last: dict[tuple[int, int], int] = {}
        self.totals: dict[tuple[str, str], int] = defaultdict(int)
        self.first = True

    def look(self, rows: list[tuple[int, str, str]], read) -> None:
        seen: dict[tuple[int, int], int] = {}
        for pid, user, name in rows:
            got = read(pid)
            if got is None:
                continue
            key = (pid, got[0])
            seen[key] = got[1]
            if key in self.last:
                grew = max(0, got[1] - self.last[key])
            else:
                # Born since the last look: all its writes so far are new. On
                # the very first look everything already running is baseline.
                grew = 0 if self.first else got[1]
            if grew:
                self.totals[(user, name)] += grew
        self.last = seen
        self.first = False

    def top(self, count: int = 25) -> list[dict]:
        ranked = sorted(self.totals.items(), key=lambda item: item[1], reverse=True)
        return [
            {"user": user, "command": name, "gb": round(total / 1e9, 3)}
            for (user, name), total in ranked[:count]
        ]


def run(args: list[str]) -> str:
    try:
        return subprocess.run(args, capture_output=True, text=True, timeout=30, check=False).stdout
    except (OSError, subprocess.SubprocessError):
        return ""


def system_counters() -> dict:
    """Numbers with no sampling gap: swap, page-outs and the SSD's own counter."""
    counters: dict = {}
    vm = run(["vm_stat"])
    for label, key in (("Swapouts", "swapouts_pages"), ("Pageouts", "pageouts_pages")):
        match = re.search(rf"{label}:\s+(\d+)", vm)
        if match:
            counters[key] = int(match.group(1))
    page = re.search(r"page size of (\d+) bytes", vm)
    counters["page_bytes"] = int(page.group(1)) if page else 16384
    swap = run(["sysctl", "-n", "vm.swapusage"]).strip()
    if swap:
        counters["swap_usage"] = swap
    smart = run(["smartctl", "-a", "/dev/disk0"])
    units = re.search(r"Data Units Written:\s+([\d,]+)", smart)
    if units:
        # NVMe data unit = 1000 x 512 bytes.
        counters["smart_written_bytes"] = int(units.group(1).replace(",", "")) * 512_000
    percent = re.search(r"Percentage Used:\s+(\d+)%", smart)
    if percent:
        counters["smart_percent_used"] = int(percent.group(1))
    return counters


def delta(now: dict, start: dict) -> dict:
    out: dict = {}
    page = now.get("page_bytes", 16384)
    for key, label in (("swapouts_pages", "swapped_out_gb"), ("pageouts_pages", "paged_out_gb")):
        if key in now and key in start:
            out[label] = round((now[key] - start[key]) * page / 1e9, 3)
    if "smart_written_bytes" in now and "smart_written_bytes" in start:
        out["ssd_written_gb"] = round((now["smart_written_bytes"] - start["smart_written_bytes"]) / 1e9, 3)
    return out


def write_report(out_dir: Path, tally: Tally, started: float, start_counters: dict) -> None:
    now_counters = system_counters()
    hours = (time.time() - started) / 3600
    report = {
        "generated_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "hours_sampled": round(hours, 2),
        "note": "per-process totals are a lower bound (short-lived processes lose their last writes); system is exact",
        "system": {**delta(now_counters, start_counters), "swap_usage_now": now_counters.get("swap_usage")},
        "top_processes": tally.top(),
        "per_day_scale": round(24 / hours, 2) if hours > 0 else None,
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "report.json.tmp").write_text(json.dumps(report, indent=2))
    os.replace(out_dir / "report.json.tmp", out_dir / "report.json")
    lines = [
        f"SSD writes sampled for {report['hours_sampled']} h (until {report['generated_utc']})",
        f"system: {report['system']}",
        "top writers (GB, lower bound):",
    ]
    lines += [f"  {row['gb']:>9}  {row['user']:<12} {row['command']}" for row in report["top_processes"]]
    (out_dir / "report.txt").write_text("\n".join(lines) + "\n")
    for name in ("report.json", "report.txt"):
        os.chmod(out_dir / name, 0o644)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", default="/Users/Shared/wasfun-io", help="report folder")
    parser.add_argument("--interval", type=float, default=5.0, help="seconds between looks")
    parser.add_argument("--report-every", type=float, default=600.0, help="seconds between report rewrites")
    parser.add_argument("--duration", type=float, default=86400.0, help="stop after this many seconds (0 = never)")
    args = parser.parse_args()

    if hasattr(os, "geteuid") and os.geteuid() != 0:
        print("io-sampler: not root; other users' processes will read as zero", file=sys.stderr)
    lib = _libproc() if DARWIN else None
    read = (lambda pid: read_writes_darwin(lib, pid)) if DARWIN else (lambda pid: read_writes_linux(None, pid))

    tally = Tally()
    started = time.time()
    start_counters = system_counters()
    out_dir = Path(args.out)
    next_report = started + args.report_every
    while True:
        tally.look(process_list(), read)
        now = time.time()
        if now >= next_report:
            write_report(out_dir, tally, started, start_counters)
            next_report = now + args.report_every
        if args.duration and now - started >= args.duration:
            break
        time.sleep(args.interval)
    write_report(out_dir, tally, started, start_counters)
    return 0


if __name__ == "__main__":
    sys.exit(main())
