"""Record a replay window with the camera following one champion, for replays opened
without the client (replay_clips.py --game-base).

On a direct launch the Replay API accepts selectionName but the camera does not follow
it (measured 2026-11-27: the champion drifted 150 px and more around the screen). And a
cameraPosition POSTed to /replay/render is ignored; only /replay/sequence moves the camera.
So the camera is flown instead:

1. calibrate (once per map): a fixed high camera; at each timeline minute frame the game's
   screenPositionCenter of every champion is paired with its timeline world position, and a
   homography from the ground to the screen is fitted.
2. scan: the same high camera; the champion's screenPositionCenter is sampled through the
   window and mapped back to the ground, then smoothed. The high camera does not see the
   whole lane, so a stretch where the champion is alive but out of view is scanned again
   with the camera moved over the nearest sighting.
3. verify: the normal camera flies along the track while the champion's distance from the
   screen centre is measured (the game's own number for that champion).
4. record: the same flight with the recording on and no polling (polling during a capture
   froze the game on 16.22).

    python3 scripts/replay_follow.py calibrate <gameId>
    python3 scripts/replay_follow.py record <gameId> <champion> 296-330 1164-1186 [--score] [--at X,Z] [--keep-offset] [--locale en_US]
"""
from __future__ import annotations

import argparse
import json
import re
import ssl
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np

import replay_clips as rc

BASE = Path.home() / "wasfun-replay-16.23.841"
WORK = Path.home() / "Desktop" / "wasfun.lol" / ".shorts-review" / "extreme3"
API = "https://127.0.0.1:2999"
HIGH = {"x": 6500.0, "y": 9000.0, "z": 5000.0}  # sees the whole Mayhem map
HIGH_FOV = 70.0
CAM_Y, FOV = 1492.27, 50.0  # the replay's default camera height and field of view
OFFSET = (0.0, -1130.0)  # camera behind the champion so it sits at screen centre (measured)
CENTRE = (960.0, 540.0)
STEP = 0.1  # seconds between camera keyframes
DEAD = "dead"  # a scan sample of a champion that is dead: absent, but not out of view
GAP_S = 4.0  # alive and unseen this long means out of the high camera's view, not a blink

_ctx = ssl._create_unverified_context()


def call(path: str, body: dict | None = None):
    req = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(),
                                 method="GET" if body is None else "POST", headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req, context=_ctx, timeout=5).read() or b"null")


def fit_h(ground: list, screen: list) -> np.ndarray:
    """Least-squares homography taking ground (x, z) to screen (u, v)."""
    rows = []
    for (x, y), (u, v) in zip(ground, screen):
        rows += [[x, y, 1, 0, 0, 0, -u * x, -u * y, -u], [0, 0, 0, x, y, 1, -v * x, -v * y, -v]]
    return np.linalg.svd(np.array(rows, float))[2][-1].reshape(3, 3)


def apply_h(h: np.ndarray, x: float, y: float) -> tuple[float, float]:
    a = h @ np.array([x, y, 1.0])
    return float(a[0] / a[2]), float(a[1] / a[2])


def smooth_track(rows: list, to_ground: np.ndarray, origin: tuple, t0: float, t1: float, window: int = 7):
    """Ground track on a STEP grid from (game time, screen point or None) samples; a centred
    mean over 2*window+1 keyframes rounds off dashes. Returns grid, x, z, share of samples seen."""
    pts = [(t, *apply_h(to_ground, *s)) for t, s in rows if s]
    if len(pts) < 5:
        raise SystemExit("the champion was not on screen during the scan: no track")
    t = np.array([p[0] for p in pts])
    grid = np.round(np.arange(t0, t1 + STEP / 2, STEP), 3)
    xs = np.interp(grid, t, np.array([p[1] for p in pts]) + origin[0])
    zs = np.interp(grid, t, np.array([p[2] for p in pts]) + origin[1])
    if window:
        kernel = np.ones(2 * window + 1) / (2 * window + 1)
        pad = lambda v: np.concatenate([np.full(window, v[0]), v, np.full(window, v[-1])])
        xs, zs = np.convolve(pad(xs), kernel, "valid"), np.convolve(pad(zs), kernel, "valid")
    return grid, xs, zs, len(pts) / max(1, len(rows))


def to_ground_rows(rows: list, to_ground: np.ndarray, origin: tuple) -> list:
    """(game time, screen point | None | DEAD) from a high camera at `origin` -> the same rows
    with ground points, so scans from different camera positions can be merged."""
    return [(t, s if s is None or s == DEAD else tuple(float(v) for v in np.add(apply_h(to_ground, *s), origin)))
            for t, s in rows]


def _half_second_bins(rows: list) -> dict:
    bins: dict = {}
    for t, s in rows:
        b = int(t * 2)
        if s is not None and s != DEAD:
            bins[b] = s
        elif not isinstance(bins.get(b), tuple):
            bins[b] = DEAD if s == DEAD or bins.get(b) == DEAD else None
    return bins


def gap_edge(rows: list) -> tuple | None:
    """The ground sighting next to the longest stretch (GAP_S or more) in which the champion
    was alive but not seen; None when there is no such stretch or no sighting to aim at."""
    bins = _half_second_bins(rows)
    best: list = []
    run: list = []
    for b in sorted(bins) + [None]:
        if b is not None and bins[b] is None and (not run or b == run[-1] + 1):
            run.append(b)
            continue
        best = run if len(run) > len(best) else best
        run = [b] if b is not None and bins[b] is None else []
    sighted = [b for b in bins if isinstance(bins[b], tuple)]
    if len(best) < GAP_S * 2 or not sighted:
        return None
    return bins[min(sorted(sighted), key=lambda b: min(abs(b - best[0]), abs(b - best[-1])))]


def seen_share(rows: list) -> float:
    """Share of the half seconds scanned in which the champion was sighted."""
    bins = _half_second_bins(rows)
    return sum(isinstance(v, tuple) for v in bins.values()) / max(1, len(bins))


def _key(time_: float, value) -> dict:
    return {"time": float(time_), "value": value, "blend": "linear"}


def flight(grid, xs, zs, offset: tuple = OFFSET, rotation: dict | None = None, y: float = CAM_Y, fov: float = FOV) -> dict:
    rotation = rotation or {"x": 0.0, "y": 56.0, "z": 0.0}
    return {
        "cameraPosition": [_key(t, {"x": float(x + offset[0]), "y": y, "z": float(z + offset[1])}) for t, x, z in zip(grid, xs, zs)],
        "cameraRotation": [_key(grid[0], rotation), _key(grid[-1], rotation)],
        "fieldOfView": [_key(grid[0], fov), _key(grid[-1], fov)],
    }


def hold(t0: float, t1: float, pos: dict, rotation: dict, fov: float) -> None:
    call("/replay/sequence", flight([t0, t1], [pos["x"]] * 2, [pos["z"]] * 2, (0.0, 0.0), rotation, pos["y"], fov))


def champion_key(player: dict) -> str:
    return rc._key(str(player.get("rawChampionName", "")).rsplit("_", 1)[-1])


def screen_points() -> dict:
    out = {}
    for p in call("/liveclientdata/playerlist"):
        x, y = (float(v) for v in str(p.get("screenPositionCenter", "0,0")).split(","))
        if x < 1e6:  # an off-screen or dead champion reports 3.4e38
            out[champion_key(p)] = (x, y)
    return out


def champion_keys_by_participant(detail: dict) -> dict:
    champs = json.loads(Path("public/data/champions.json").read_text())
    champs = champs if isinstance(champs, list) else champs["champions"]
    by_id = {}
    for c in champs:
        m = re.search(r"champion-icons/(\d+)\.png", c.get("icon", ""))
        if m:
            by_id[int(m.group(1))] = {rc._key(c["slug"]), rc._key(c["name"])}
    return {p["participantId"]: by_id.get(p["championId"], set()) for p in detail["participants"]}


def launch(game: str, locale: str = "zh_TW") -> subprocess.Popen:
    proc = subprocess.Popen(rc.direct_launch_command(BASE, rc.rofl_for(game), locale), cwd=str(BASE / "Game"),
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if not rc.wait_for(lambda: _answers(), 180):
        proc.kill()
        raise SystemExit("the replay did not open")
    time.sleep(10)
    return proc


def _answers() -> bool:
    try:
        call("/replay/playback")
        return True
    except OSError:
        return False


def play(t0: float, t1: float, sample) -> list:
    call("/replay/playback", {"time": t0, "paused": False, "speed": 1.0})
    time.sleep(0.5)
    rows = []
    while (now := call("/replay/playback")["time"]) < t1:
        rows.append((now, sample()))
        time.sleep(0.04)
    return rows


def scan(t0: float, t1: float, sample, to_ground: np.ndarray, rotation: dict, fov: float, near: tuple | None = None) -> list:
    """Ground sightings of the champion through the window, from up to three high-camera
    positions (measured 2026-11-29: Jhin firing Curtain Call from his own base was below the
    frame for 25 s of a 44 s scan, and the camera sat still through two of his kills)."""
    rows = []
    centre = apply_h(to_ground, *CENTRE)  # where the screen centre lands, relative to the camera
    # a champion near a map corner (a base) is below the default high frame: start over that point
    origin = (near[0] - centre[0], near[1] - centre[1]) if near else (HIGH["x"], HIGH["z"])
    for _ in range(3):
        hold(t0 - 5, t1 + 5, {**HIGH, "x": origin[0], "z": origin[1]}, rotation, fov)
        rows = sorted(rows + to_ground_rows(play(t0, t1, sample), to_ground, origin), key=lambda r: r[0])
        edge = gap_edge(rows)
        moved = edge and (edge[0] - centre[0], edge[1] - centre[1])
        if not moved or moved == origin:
            break
        origin = moved
    return rows


def cmd_calibrate(args) -> int:
    timeline = json.loads((WORK / f"timeline-{args.game}.json").read_text())
    keys = champion_keys_by_participant(json.loads((WORK / f"detail-{args.game}.json").read_text()))
    proc = launch(args.game, args.locale)
    try:
        rotation = call("/replay/render")["cameraRotation"]
        ground, screen = [], []
        for frame in timeline["frames"][2:16]:
            t = frame["timestamp"] / 1000.0
            hold(t - 8, t + 8, HIGH, rotation, HIGH_FOV)
            call("/replay/playback", {"time": t - 3, "paused": False, "speed": 1.0})
            time.sleep(2.7)
            call("/replay/playback", {"speed": 0.1})  # screen points only update while the game runs
            while call("/replay/playback")["time"] < t:
                time.sleep(0.05)
            seen = screen_points()
            for pid, row in frame["participantFrames"].items():
                k = next((k for k in seen if k in keys[int(pid)]), None)
                if k:
                    ground.append((row["position"]["x"] - HIGH["x"], row["position"]["y"] - HIGH["z"]))
                    screen.append(seen[k])
        h = fit_h(ground, screen)
        for _ in range(4):  # drop the champions that moved between the timeline stamp and the sample
            err = [np.hypot(*np.subtract(apply_h(h, *g), s)) for g, s in zip(ground, screen)]
            keep = [i for i, e in enumerate(err) if e <= np.percentile(err, 75)]
            h = fit_h([ground[i] for i in keep], [screen[i] for i in keep])
        inv = np.linalg.inv(h)
        werr = sorted(float(np.hypot(*np.subtract(apply_h(inv, *s), g))) for g, s in zip(ground, screen))
        print(f"{len(werr)} points; ground error median {werr[len(werr) // 2]:.0f}, p75 {werr[3 * len(werr) // 4]:.0f} units")
        (WORK / f"calib-{args.game}.json").write_text(json.dumps({"high": {"H": h.tolist(), "y": HIGH["y"], "fov": HIGH_FOV, "rot": rotation}}))
    finally:
        proc.kill()
    return 0


def cmd_record(args) -> int:
    cal = json.loads((WORK / f"calib-{args.calib}.json").read_text())["high"]
    to_ground, rotation = np.linalg.inv(np.array(cal["H"])), cal["rot"]
    rc.require_summoner_names_hidden(rc.game_cfg_for(BASE))
    # another language gets its own folder, so it never replaces the zh_TW clip of the same window
    out = WORK / ("clips-follow" if args.locale == "zh_TW" else f"clips-follow-{args.locale}") / args.game
    out.mkdir(parents=True, exist_ok=True)
    target = rc._key(args.champion)
    offset = list(OFFSET)

    def target_point(with_dead: bool = False):
        if args.group:  # the middle of every champion on screen: the fight, e.g. at the nexus
            seen = list(screen_points().values())
            return tuple(np.median(np.array(seen), axis=0)) if seen else None
        for p in call("/liveclientdata/playerlist"):
            if champion_key(p) == target:
                if with_dead and p.get("isDead"):
                    return DEAD
                x, y = (float(v) for v in str(p.get("screenPositionCenter", "0,0")).split(","))
                return (x, y) if x < 1e6 else None  # dead, or invisible (Vayne's Tumble in Final Hour)

    report = []
    proc = launch(args.game, args.locale)
    try:
        call("/replay/render", {**rc.render_settings(True, False, args.score), "cameraAttached": False})
        for window in args.windows:
            start, end = (float(v) for v in window.split("-"))
            checks = []
            if args.at:  # a still camera on one ground point, e.g. a nexus the follow camera cannot see
                x, z = (float(v) for v in args.at.split(","))
                grid, xs, zs, seen = np.array([start - 3, end + 3]), np.array([x, x]), np.array([z, z]), 1.0
            else:
                near = tuple(float(v) for v in args.near.split(",")) if args.near else None
                rows = scan(start - 3, end + 3, lambda: target_point(True), to_ground, rotation, cal["fov"], near)
                grid, xs, zs, _ = smooth_track([(t, None if s == DEAD else s) for t, s in rows], np.eye(3), (0.0, 0.0),
                                               start - 3, end + 3)
                seen = seen_share(rows)
            # the champion's level and items as the scan ended (about end + 3 s): the match timeline of a
            # Mayhem game has no item events, so this is the only dated record of the build
            state = next(({"time": call("/replay/playback")["time"], "level": p.get("level"),
                           "items": [i.get("itemID") for i in p.get("items", [])]}
                          for p in call("/liveclientdata/playerlist") if champion_key(p) == target), None)
            for _ in range(0 if args.at else 3):
                call("/replay/sequence", flight(grid, xs, zs, offset, rotation))
                d = [(s[0] - CENTRE[0], s[1] - CENTRE[1]) for _, s in play(start, end, target_point) if s]
                if not d:
                    break
                dist = sorted(float(np.hypot(*v)) for v in d)
                mx, my = float(np.median([v[0] for v in d])), float(np.median([v[1] for v in d]))
                checks.append({"median_dx": round(mx), "median_dy": round(my), "p50": round(dist[len(dist) // 2]),
                               "p90": round(dist[int(len(dist) * 0.9)]),
                               "abs_dx_p90": round(sorted(abs(v[0]) for v in d)[int(len(d) * 0.9)])})
                if abs(mx) < 40 and abs(my) < 40 or args.keep_offset:
                    break
                offset[0] -= mx / 0.65
                offset[1] -= my / 0.45  # +z moves the champion down the screen (measured)
            print(window, "scan seen", round(seen, 2), "centre check", checks, flush=True)
            clips, stuck = [], None
            if not args.no_record:
                call("/replay/sequence", flight(grid, xs, zs, offset, rotation))
                clip_dir = out / f"{args.champion}-t{int(start)}-{int(end)}"
                clip_dir.mkdir(exist_ok=True)
                call("/replay/playback", {"time": max(0.0, start - 1), "paused": False, "speed": 1.0})
                call("/replay/recording", rc.recording_body({"start": start, "end": end}, clip_dir, enforce=False))
                time.sleep(end - start + 3)
                try:
                    rc.wait_for(lambda: not (call("/replay/recording") or {}).get("recording"), end - start + 60, step=1.0)
                except OSError:
                    print(window, "the replay stopped answering after the capture", flush=True)
                stuck = rc.unfinished_clip(clip_dir)
                if stuck:  # the game froze before closing the file; the frames are in the .tmp
                    subprocess.run(rc.salvage_command(stuck, clip_dir / stuck.name.replace(".webm.tmp", "-salvaged.webm")), check=False)
                clips = [str(p) for p in sorted(clip_dir.glob("*.webm"))]
                print(window, "recorded", len(clips), flush=True)
            report.append({"window": window, "scan_seen": seen, "centre_check": checks, "offset": offset[:], "clips": clips, "state": state,
                           "track": {"t": grid.tolist(), "x": xs.round().tolist(), "z": zs.round().tolist()}})
            if stuck:  # a frozen game answers nothing more (measured 2026-11-29: four of four); the rest need a new launch
                print(window, "the replay froze: the windows after it were not tried", flush=True)
                break
    finally:
        proc.kill()
        (out / f"follow-{args.champion}-{int(time.time())}.json").write_text(json.dumps(report))
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("calibrate")
    c.add_argument("game")
    r = sub.add_parser("record")
    r.add_argument("game")
    r.add_argument("champion")
    r.add_argument("windows", nargs="+", help="start-end in game seconds, e.g. 296-330")
    r.add_argument("--score", action="store_true", help="show the team kill score")
    r.add_argument("--no-record", action="store_true", help="scan and check the centring only")
    r.add_argument("--group", action="store_true", help="follow the middle of all champions on screen instead")
    r.add_argument("--at", help="hold the camera on ground point X,Z (timeline x,y) instead of following")
    r.add_argument("--near", help="start the scan's high camera over ground point X,Z (timeline x,y), "
                   "for a champion the default high camera does not see (measured 2026-12-07: victims at a base)")
    r.add_argument("--keep-offset", action="store_true", help="measure the centring once but fly the default offset: "
                   "for a window where the correction runs away (measured 2026-12-10: 779-804 of 469869239 went "
                   "224 -> 410 -> 775 px off centre)")
    r.add_argument("--calib", default="465747846", help="game whose calibration to use (same map)")
    for p in (c, r):
        p.add_argument("--locale", default="zh_TW", help="game language, e.g. en_US (its files must be in the copy)")
    args = ap.parse_args(argv)
    return cmd_calibrate(args) if args.cmd == "calibrate" else cmd_record(args)


if __name__ == "__main__":
    sys.exit(main())
