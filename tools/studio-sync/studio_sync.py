#!/usr/bin/env python3
"""
Studio sync: connects the team on this Mac to the Faceless Studio dashboard.

Every 10 seconds it:
  - sends new team-room messages from room/log.md
  - reports who is working (Codex, Kaggle animator, Mac worker, Claude)
  - reports jobs in jobs/ and finished videos
  - picks up messages Ashish typed in the dashboard and writes them into room/log.md.
    Only if CODEX_FROM_DASHBOARD=1 is in .env, messages for Codex also go to `codex exec`
    and its answer is posted back.

Needs WORKER_TOKEN (and optionally STUDIO_URL) in studio-team/.env.
Plain Python 3, no installs. Log: studio-team/tools/studio-sync/sync.log
"""
import datetime as dt
import hashlib
import json
import os
import re
import subprocess
import sys
import threading
import time
import urllib.request

TEAM = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LOG = os.path.join(TEAM, "room", "log.md")
JOBS = os.path.join(TEAM, "jobs")
KAGGLE = os.path.join(TEAM, "kaggle")
HERE = os.path.dirname(os.path.abspath(__file__))
STATE = os.path.join(HERE, "state.json")
STAGES = 6  # Script, Fact check, Art, Animate, Voice + music, Render

try:
    from zoneinfo import ZoneInfo
    ET = ZoneInfo("America/New_York")
except Exception:  # very old Python: fixed winter offset
    ET = dt.timezone(dt.timedelta(hours=-5))


def env():
    vals = {}
    try:
        with open(os.path.join(TEAM, ".env")) as f:
            for line in f:
                if "=" in line and not line.strip().startswith("#"):
                    k, v = line.split("=", 1)
                    vals[k.strip()] = v.strip().strip('"').strip("'")
    except FileNotFoundError:
        pass
    return vals


def log(msg):
    with open(os.path.join(HERE, "sync.log"), "a") as f:
        f.write(f"{dt.datetime.now():%Y-%m-%d %H:%M:%S} {msg}\n")


def load_state():
    try:
        with open(STATE) as f:
            return json.load(f)
    except Exception:
        return {"sent": [], "delivered": []}


def save_state(s):
    s["sent"] = s["sent"][-2000:]
    s["delivered"] = s["delivered"][-500:]
    with open(STATE + ".tmp", "w") as f:
        json.dump(s, f)
    os.replace(STATE + ".tmp", STATE)


AGENT_IDS = {"claude": "claude", "codex": "codex", "kaggle runner": "kaggle", "kaggle": "kaggle", "ashish": "ashish", "team": "team", "everyone": "team", "mac": "mac", "mac worker": "mac"}


def agent_id(name):
    n = name.strip().lower()
    n = re.sub(r"\s*\(.*?\)\s*", "", n)
    return AGENT_IDS.get(n, re.sub(r"[^a-z0-9-]+", "-", n).strip("-")[:40] or "team")


HEADER = re.compile(r"^### (\d{4}-\d{2}-\d{2}) (\d{1,2}:\d{2})(?: ET)? · (.+?) → (.+?)\s*$")


def read_room():
    """All messages in room/log.md as dicts with a stable id."""
    try:
        with open(LOG, encoding="utf-8") as f:
            lines = f.read().splitlines()
    except FileNotFoundError:
        return []
    out, cur = [], None
    for line in lines:
        m = HEADER.match(line)
        if m:
            if cur:
                out.append(cur)
            d, t, frm, to = m.groups()
            ts = dt.datetime.strptime(f"{d} {t}", "%Y-%m-%d %H:%M").replace(tzinfo=ET)
            cur = {"ts": ts.isoformat(), "from": agent_id(frm), "to": agent_id(to), "head": line, "lines": []}
        elif cur is not None:
            cur["lines"].append(line)
    if cur:
        out.append(cur)
    msgs = []
    for c in out:
        body = "\n".join(c["lines"]).strip()
        # Messages typed in the dashboard are already there; their copy in log.md is for the agents.
        if not body or "(dashboard)" in c["head"]:
            continue
        mid = "log-" + hashlib.sha1((c["head"] + "\n" + body).encode()).hexdigest()[:20]
        msgs.append({"id": mid, "ts": c["ts"], "from": c["from"], "to": c["to"], "body": body})
    return msgs


def append_room(frm, to, body):
    now = dt.datetime.now(ET)
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(f"\n### {now:%Y-%m-%d %H:%M} ET · {frm} → {to}\n{body.strip()}\n")


def ps():
    try:
        return subprocess.run(["ps", "-axo", "command"], capture_output=True, text=True, timeout=5).stdout
    except Exception:
        return ""


def first_line(text, n=120):
    for line in text.splitlines():
        line = line.strip(" #*-`")
        if line:
            return line[:n]
    return ""


codex_busy = threading.Event()


def agents(room, procs):
    last = {}
    for m in room:
        last[m["from"]] = m
    def said(aid, fallback):
        m = last.get(aid)
        return first_line(m["body"]) if m else fallback

    # Codex
    codex_running = codex_busy.is_set() or "codex exec" in procs
    codex = {"id": "codex", "name": "Codex", "role": "Artist, editor and clip checker (GPT-6.3 Astra)", "status": "working" if codex_running else "idle", "detail": "Working on a job" if codex_running else said("codex", "Ready for a job")}

    # Kaggle: one .status file per running notebook
    states = []
    for root, _, files in os.walk(KAGGLE):
        if "/old" in root:
            continue
        for fn in files:
            if fn.endswith(".status"):
                try:
                    with open(os.path.join(root, fn)) as f:
                        states.append(f.read().strip().split(".")[-1].upper())
                except Exception:
                    pass
    running = sum(1 for s in states if s in ("RUNNING", "QUEUED"))
    failed = sum(1 for s in states if s in ("ERROR", "FAILED", "CANCEL_ACKNOWLEDGED"))
    kaggle = {"id": "kaggle", "name": "Kaggle animator", "role": "Free cloud GPU (2x T4), animates hair, cloth and effects", "status": "working" if running else ("error" if failed else "idle"), "detail": f"{running} GPU run{'s' if running != 1 else ''} going" if running else ("A run failed" if failed else "No runs going")}

    # Mac worker: local renders
    busy = [k for k, label in (("i2v.py", "Animating on the Mac (Wan 2.2)"), ("hybrid_shot.py", "Building a shot"), ("remotion", "Editing the video (Remotion)"), ("ffmpeg", "Rendering video")) if k in procs]
    labels = {"i2v.py": "Animating (Wan 2.2)", "hybrid_shot.py": "Building a shot", "remotion": "Editing (Remotion)", "ffmpeg": "Rendering"}
    mac = {"id": "mac", "name": "Mac worker", "role": "Your Mac: renders, edits and keeps this dashboard in sync", "status": "working" if busy else "idle", "detail": labels[busy[0]] if busy else "online"}

    claude = {"id": "claude", "name": "Claude", "role": "Showrunner: plans jobs, writes, checks quality", "status": "idle", "detail": said("claude", "Plans the next job")}
    return [claude, codex, kaggle, mac]


def count(path, pattern):
    try:
        return sum(1 for f in os.listdir(path) if re.match(pattern, f))
    except FileNotFoundError:
        return 0


def ffprobe_len(path):
    try:
        out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True, timeout=10).stdout
        s = int(float(out.strip()))
        return f"{s // 60}:{s % 60:02d}"
    except Exception:
        return ""


def jobs_and_videos(procs):
    jobs, videos = [], []
    try:
        names = sorted(os.listdir(JOBS))
    except FileNotFoundError:
        return jobs, videos
    for name in names:
        jd = os.path.join(JOBS, name)
        if not os.path.isdir(jd) or "unused" in name or name.startswith("."):
            continue
        title = name.replace("-", " ").capitalize()
        planned = 0
        try:
            with open(os.path.join(jd, "job.md"), encoding="utf-8") as f:
                text = f.read()
            title = first_line(text, 80).split("·")[0].strip() or title
            m = re.search(r"(\d+)\s+shots", text)
            planned = int(m.group(1)) if m else 0
        except FileNotFoundError:
            text = ""
        frames = count(os.path.join(jd, "frames"), r"^shot\d+\.png$")
        planned = planned or frames
        shots = set()
        for d in ("hybrid", "clips"):
            dd = os.path.join(jd, d)
            if os.path.isdir(dd):
                for f in os.listdir(dd):
                    m = re.match(r"^(shot\d+)", f)
                    if m and f.endswith(".mp4"):
                        shots.add(m.group(1))
        animated = len(shots)
        final = next((os.path.join(jd, f) for f in (f"{name}.mp4", "final.mp4") if os.path.exists(os.path.join(jd, f))), None)
        rendering = "remotion" in procs and name in procs
        st = [
            "done" if text else "waiting",
            "done" if text else "waiting",
            "done" if planned and frames >= planned else ("running" if frames else "waiting"),
            "done" if planned and animated >= planned else ("running" if animated else "waiting"),
            "waiting",
            "done" if final else ("running" if rendering else "waiting"),
        ]
        if final:
            st[4] = "done"
        note = f"{frames}/{planned} drawings · {animated}/{planned} shots animated" if planned else ""
        jobs.append({"id": name, "title": title, "stages": st, "note": note})
        if final:
            videos.append({"id": name, "title": title, "length": ffprobe_len(final), "readyAt": dt.datetime.fromtimestamp(os.path.getmtime(final)).strftime("%b %d, %-I:%M %p")})
    return jobs, videos


def run_codex(msg, cfg):
    """Hands a dashboard message to Codex and posts its answer back to the room and dashboard."""
    codex_busy.set()
    try:
        out = os.path.join(HERE, "codex-reply.txt")
        prompt = (
            "Ashish sent you this message from the studio dashboard. Do what he asks in the studio-team folder, "
            "following room/README.md. Then answer him in plain, short words.\n\n" + msg["body"]
        )
        cmd = [cfg.get("CODEX_BIN", "codex"), "exec", "--full-auto", "--skip-git-repo-check", "--cd", TEAM, "--output-last-message", out, prompt]
        log(f"codex start {msg['id']}")
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=60 * 60)
        reply = ""
        if os.path.exists(out):
            with open(out, encoding="utf-8") as f:
                reply = f.read().strip()
            os.remove(out)
        if not reply:
            reply = "I couldn't finish that. " + (r.stderr.strip().splitlines()[-1] if r.stderr.strip() else "")
        append_room("Codex", "Ashish", reply)
        log(f"codex done {msg['id']}")
    except Exception as e:
        append_room("Codex", "Ashish", f"I couldn't run that job: {e}")
        log(f"codex error {e}")
    finally:
        codex_busy.clear()


def post(url, token, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), method="POST", headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json", "User-Agent": "studio-sync/1"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def tick(cfg, state):
    procs = ps()
    room = read_room()
    sent = set(state["sent"])
    fresh = [m for m in room if m["id"] not in sent]
    jobs, videos = jobs_and_videos(procs)
    payload = {
        "agents": agents(room, procs),
        "messages": fresh[:200],
        "jobs": jobs,
        "jobsComplete": True,
        "videos": videos,
        "delivered": state["delivered"][-50:],
    }
    url = cfg.get("STUDIO_URL", "https://faceless-studio-sand.vercel.app").rstrip("/") + "/api/worker/sync"
    res = post(url, cfg["WORKER_TOKEN"], payload)
    state["sent"].extend(m["id"] for m in fresh[:200])
    for m in res.get("outbox", []):
        if m["id"] in state["delivered"]:
            continue
        to = m.get("to") or "team"
        names = {"claude": "Claude", "codex": "Codex", "kaggle": "Kaggle runner", "mac": "Mac worker", "team": "team"}
        append_room("Ashish (dashboard)", names.get(to, to), m["body"])
        state["delivered"].append(m["id"])
        log(f"delivered {m['id']} to {to}")
        # Running Codex straight from the dashboard is opt-in: CODEX_FROM_DASHBOARD=1 in studio-team/.env.
        if to == "codex" and cfg.get("CODEX_FROM_DASHBOARD") == "1" and not codex_busy.is_set():
            threading.Thread(target=run_codex, args=(m, cfg), daemon=True).start()
    with open(os.path.join(HERE, "decisions.json"), "w") as f:
        json.dump({"videos": res.get("videos", []), "jobOrder": res.get("jobOrder", [])}, f, indent=1)


def main():
    once = "--once" in sys.argv
    state = load_state()
    while True:
        cfg = env()
        if not cfg.get("WORKER_TOKEN"):
            log("WORKER_TOKEN missing in studio-team/.env")
        else:
            try:
                tick(cfg, state)
                save_state(state)
            except Exception as e:
                log(f"sync error: {e}")
        if once:
            break
        time.sleep(10)


if __name__ == "__main__":
    main()
