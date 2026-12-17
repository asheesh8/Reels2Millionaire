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
import queue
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
        if final and not os.path.exists(os.path.join(jd, "FINAL")):
            final = None  # a draft cut isn't a video for review until the team marks it FINAL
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
            v = {"id": name, "title": title, "length": ffprobe_len(final), "readyAt": dt.datetime.fromtimestamp(os.path.getmtime(final)).strftime("%b %d, %-I:%M %p")}
            v.update(post_info(jd))
            videos.append(v)
    return jobs, videos


def post_info(jd):
    """Send-screen prefill from the job's post.json: {caption, hashtags (5), platforms}."""
    try:
        with open(os.path.join(jd, "post.json"), encoding="utf-8") as f:
            p = json.load(f)
    except (OSError, ValueError):
        return {}
    out = {}
    if isinstance(p.get("caption"), str):
        out["caption"] = p["caption"]
    if isinstance(p.get("hashtags"), list):
        out["hashtags"] = [str(h) for h in p["hashtags"]][:5]
    if isinstance(p.get("platforms"), list):
        out["platforms"] = [str(x) for x in p["platforms"]][:4]
    if isinstance(p.get("title"), str) and p["title"].strip():
        out["title"] = p["title"].strip()
    return out


def push_songs(cfg, state):
    """When a reel is FINAL and has song.json, line its song up in the Editor (YouTube link only).
    The dashboard never overwrites an edit Ashish changed by hand. Retries every 5 minutes until it takes."""
    done = state.setdefault("songs", {})
    tried = state.setdefault("songs_tried", {})
    for job in sorted(os.listdir(JOBS)):
        jd = os.path.join(JOBS, job)
        sp = os.path.join(jd, "song.json")
        if not (os.path.exists(sp) and os.path.exists(os.path.join(jd, "FINAL"))):
            continue
        sig = str(int(os.path.getmtime(sp)))
        if done.get(job) == sig or time.time() - tried.get(job, 0) < 300:
            continue
        tried[job] = time.time()
        try:
            with open(sp, encoding="utf-8") as f:
                song = json.load(f)
            song.setdefault("clipId", f"{job}/{job}.mp4")
            url = cfg.get("STUDIO_URL", "https://faceless-studio-sand.vercel.app").rstrip("/") + "/api/worker/edit"
            res = post(url, cfg["WORKER_TOKEN"], song)
            done[job] = sig
            log(f"song for {job}: {'lined up in the Editor' if res.get('applied') else 'kept the hand-made edit'}")
        except Exception as e:  # endpoint not deployed yet, network, bad file: try again later
            log(f"song for {job}: not yet ({e})")


def find_codex(cfg):
    """The codex command-line tool: CODEX_BIN, PATH, the Codex/ChatGPT desktop app bundle, or common install spots."""
    import glob
    import shutil
    home = os.path.expanduser("~")
    cands = [cfg.get("CODEX_BIN", ""), shutil.which("codex") or ""]
    for app in ("/Applications", os.path.join(home, "Applications")):
        for name in ("Codex.app", "ChatGPT.app", "OpenAI Codex.app"):
            base = os.path.join(app, name, "Contents")
            cands += [os.path.join(base, sub, "codex") for sub in ("Resources", "MacOS", "Resources/bin", "Resources/app/bin")]
            cands += glob.glob(os.path.join(base, "Resources", "**", "codex"), recursive=True)[:5]
    cands += ["/opt/homebrew/bin/codex", "/usr/local/bin/codex", os.path.join(home, ".local/bin/codex"), os.path.join(home, ".codex/bin/codex"), os.path.join(home, ".npm-global/bin/codex"), os.path.join(home, ".bun/bin/codex")]
    cands += sorted(glob.glob(os.path.join(home, ".nvm/versions/node/*/bin/codex")), reverse=True)
    for c in cands:
        if c and os.path.isfile(c) and os.access(c, os.X_OK):
            return c
    return None


codex_q = queue.Queue()


def run_codex(msg, cfg):
    """Hands a dashboard message to Codex and posts its answer back to the room and dashboard."""
    codex_busy.set()
    try:
        exe = find_codex(cfg)
        if not exe:
            log("codex: command-line tool not found (set CODEX_BIN in studio-team/.env)")
            append_room("Codex", "Ashish", "I can't answer from the dashboard yet: the Mac can't find my command-line tool. Claude is fixing it.")
            return
        out = os.path.join(HERE, "codex-reply.txt")
        prompt = (
            "Ashish sent you this message from the studio dashboard team chat. If it's a job, do it in the studio-team folder, "
            "following room/README.md. Then answer him in plain, short, friendly words like a teammate texting.\n\n" + msg["body"]
        )
        log(f"codex start {msg['id']} via {exe}")
        env = dict(os.environ)
        env["PATH"] = os.path.dirname(exe) + os.pathsep + env.get("PATH", "")
        # Codex CLI flags changed between versions: try the newest spelling first, fall back on a usage error.
        tries = [
            ["exec", "--sandbox", "workspace-write", "--skip-git-repo-check", "--cd", TEAM, "--output-last-message", out, prompt],
            ["exec", "--sandbox", "workspace-write", "--skip-git-repo-check", "-C", TEAM, "-o", out, prompt],
        ]  # Never fall back to the user's default (it may be full access) or a bypass flag.
        reply, r = "", None
        for args in tries:
            r = subprocess.run([exe] + args, capture_output=True, text=True, timeout=60 * 60, env=env, cwd=TEAM, stdin=subprocess.DEVNULL)
            if os.path.exists(out):
                with open(out, encoding="utf-8") as f:
                    reply = f.read().strip()
                os.remove(out)
            if r.returncode == 2 and not reply:
                log(f"codex usage error with {args[:3]}: {r.stderr.strip()[:600]}")
                continue
            if not reply and r.returncode == 0:
                reply = r.stdout.strip()[-3000:]
            break
        if not reply:
            log(f"codex exit {r.returncode}: {(r.stderr or r.stdout).strip()[-800:]}")
            help_ = subprocess.run([exe, "exec", "--help"], capture_output=True, text=True, timeout=30, env=env).stdout
            log("codex exec --help: " + help_[:2500].replace("\n", " | "))
            reply = "I couldn't run that one from the dashboard yet. Claude is looking into it."
        append_room("Codex", "Ashish", reply)
        log(f"codex done {msg['id']}")
    except Exception as e:
        append_room("Codex", "Ashish", f"I couldn't run that job: {e}")
        log(f"codex error {e}")
    finally:
        codex_busy.clear()


def codex_worker():
    while True:
        m, cfg = codex_q.get()
        run_codex(m, cfg)


def retry_missed_codex(cfg):
    """Once: re-run Ashish's last dashboard message to Codex that failed because the tool wasn't found."""
    marker = os.path.join(HERE, "codex-retried-2")
    if os.path.exists(marker) or not find_codex(cfg):
        return
    open(marker, "w").close()
    try:
        with open(LOG, encoding="utf-8") as f:
            blocks = re.split(r"\n(?=### )", f.read())
    except FileNotFoundError:
        return
    fails = ("No such file or directory: 'codex'", "For more information, try", "couldn't run that one")
    for i in range(len(blocks) - 1, -1, -1):
        head = blocks[i].splitlines()[0] if blocks[i].strip() else ""
        if "Ashish (dashboard) → Codex" in head:
            later = [x for x in blocks[i + 1:] if "· Codex → Ashish" in x.splitlines()[0]]
            if later and all(any(f in x for f in fails) for x in later):
                log("codex: retrying the last message that failed")
                codex_q.put(({"id": "retry", "body": "\n".join(blocks[i].splitlines()[1:]).strip()}, cfg))
            return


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
    with export_lock:
        updates = list(export_updates)
    if updates:
        payload["exports"] = updates
    url = cfg.get("STUDIO_URL", "https://faceless-studio-sand.vercel.app").rstrip("/") + "/api/worker/sync"
    res = post(url, cfg["WORKER_TOKEN"], payload)
    state["sent"].extend(m["id"] for m in fresh[:200])
    with export_lock:
        del export_updates[: len(updates)]
    for x in res.get("exports", []):
        if x.get("id") and x["id"] not in export_seen:
            export_seen.add(x["id"])
            export_q.put(x)
    for m in res.get("outbox", []):
        if m["id"] in state["delivered"]:
            continue
        to = m.get("to") or "team"
        frm = m.get("from") or "ashish"
        names = {"claude": "Claude", "codex": "Codex", "kaggle": "Kaggle runner", "mac": "Mac worker", "team": "team", "ashish": "Ashish", "editor": "Editor"}
        # Cloud agents' and quick-answer replies are mirrored too, marked "(dashboard)" so they aren't re-sent.
        append_room(f"{names.get(frm, frm)} (dashboard)", names.get(to, to), m["body"])
        state["delivered"].append(m["id"])
        log(f"delivered {m['id']} to {to}")
        # Running Codex straight from the dashboard is opt-in: CODEX_FROM_DASHBOARD=1 in studio-team/.env.
        if frm == "ashish" and to == "codex" and cfg.get("CODEX_FROM_DASHBOARD") == "1":
            codex_q.put((m, cfg))
    with open(os.path.join(HERE, "decisions.json"), "w") as f:
        json.dump({"videos": res.get("videos", []), "jobOrder": res.get("jobOrder", [])}, f, indent=1)
    push_songs(cfg, state)


# ---------------------------------------------------------------- clip uploads
# Every new render in jobs/ gets a small web copy (fits one request) and a still,
# uploaded to the dashboard's private storage so it shows on the Clips page.
CACHE = os.path.join(HERE, "cache")
UPLOADS = os.path.join(HERE, "uploads.json")
MAX_BYTES = 4_300_000
SKIP_DIRS = {"edit", "public", "node_modules", "frames", "unused", "tmp"}


def load_uploads():
    try:
        with open(UPLOADS) as f:
            return json.load(f)
    except Exception:
        return {"files": {}, "hashes": {}}


def save_uploads(u):
    with open(UPLOADS + ".tmp", "w") as f:
        json.dump(u, f)
    os.replace(UPLOADS + ".tmp", UPLOADS)


def renders():
    """(job, relative path, full path) for every mp4 under jobs/, oldest first."""
    found = []
    try:
        names = sorted(os.listdir(JOBS))
    except FileNotFoundError:
        return found
    for job in names:
        jd = os.path.join(JOBS, job)
        if not os.path.isdir(jd) or job.startswith(".") or "unused" in job:
            continue
        for root, dirs, files in os.walk(jd):
            dirs[:] = [d for d in dirs if d not in SKIP_DIRS and not d.startswith(".")]
            for f in files:
                if f.endswith(".mp4") and not f.startswith("."):
                    full = os.path.join(root, f)
                    found.append((job, os.path.relpath(full, JOBS), full))
    found.sort(key=lambda x: os.path.getmtime(x[2]))
    return found


def is_final(job):
    return os.path.exists(os.path.join(JOBS, job, "FINAL"))


def describe(job, rel):
    """kind, source, shot, label for a file like full-video-01/clips/a/shot02_4k.mp4."""
    parts = rel.split("/")
    name = parts[-1][:-4]
    folders = [p.lower() for p in parts[1:-1]]
    low = rel.lower()
    if name in (job, "final") and len(parts) == 2:
        # Only a cut the team has signed off (an empty FINAL file in the job folder) is the full video.
        if is_final(job):
            return "video", "edit", None, "Full video"
        return "clip", "edit", None, "Draft cut"
    if "exports" in folders:
        what = "with music" if "_music_" in name else "no music"
        return "clip", "edit", None, f"Export · {what}"
    if "veo" in folders or "_veo" in low:
        source = "veo"
    elif "kaggle" in low or any(f in ("a", "b", "c", "d") for f in folders):
        source = "kaggle"
    elif "mac" in folders or name.endswith("_mac"):
        source = "mac"
    elif "hybrid" in folders or "_new" in name:
        source = "hybrid"
    elif "codex" in low:
        source = "codex"
    else:
        source = "other"
    m = re.search(r"shots?(\d+)(?:-(\d+))?", name)
    shot = m.group(1) if m else None
    if m:
        rest = (name[:m.start()] + " " + name[m.end():]).replace("_", " ").replace(source, "" if source != "other" else source)
        rest = " ".join(rest.split())
        head = f"Shots {m.group(1)}-{m.group(2)}" if m.group(2) else f"Shot {shot}"
        label = head + (f" · {rest}" if rest else "")
    else:
        label = name.replace("_", " ").replace("-", " ")
    return "clip", source, shot, label[:110]


def probe(path):
    try:
        out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate:format=duration", "-of", "json", path], capture_output=True, text=True, timeout=20).stdout
        j = json.loads(out)
        st = (j.get("streams") or [{}])[0]
        num, _, den = (st.get("r_frame_rate") or "0/1").partition("/")
        fps = float(num) / float(den or 1) if float(den or 1) else 0
        return {"duration": float(j.get("format", {}).get("duration") or 0), "fps": round(fps, 3), "width": st.get("width") or 0, "height": st.get("height") or 0}
    except Exception:
        return {"duration": 0, "fps": 0, "width": 0, "height": 0}


def web_copy(src, dst, info):
    """Small, fast-start H.264 copy (long side 1280), keeping any sound."""
    w, h = info["width"] or 720, info["height"] or 1280
    scale = "scale=-2:'min(1280,ih)'" if h >= w else "scale='min(1280,iw)':-2"
    base = ["ffmpeg", "-y", "-v", "error", "-i", src, "-map", "0:v:0", "-map", "0:a:0?", "-vf", scale + ",format=yuv420p", "-c:v", "libx264", "-preset", "veryfast",
            "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart"]
    subprocess.run(base + ["-crf", "19", dst], check=True, timeout=600)
    if os.path.getsize(dst) > MAX_BYTES and info["duration"] > 0:
        kbps = max(300, int(MAX_BYTES * 8 * 0.9 / info["duration"] / 1000) - 128)
        subprocess.run(base + ["-b:v", f"{kbps}k", "-maxrate", f"{kbps}k", "-bufsize", f"{kbps * 2}k", dst], check=True, timeout=600)
    return os.path.getsize(dst) <= MAX_BYTES


def still(src, dst, info):
    at = min(0.5, max(0.0, info["duration"] / 3))
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{at:.2f}", "-i", src, "-frames:v", "1", "-vf", "scale=-2:480", "-q:v", "6", dst], check=True, timeout=60)


def send_file(cfg, params, path, ctype):
    from urllib.parse import urlencode
    url = cfg.get("STUDIO_URL", "https://faceless-studio-sand.vercel.app").rstrip("/") + "/api/worker/upload?" + urlencode(params)
    with open(path, "rb") as f:
        body = f.read()
    req = urllib.request.Request(url, data=body, method="POST", headers={"Authorization": f"Bearer {cfg['WORKER_TOKEN']}", "Content-Type": ctype, "User-Agent": "studio-sync/1"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read().decode())


def file_hash(path):
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def upload_new(cfg, up):
    os.makedirs(CACHE, exist_ok=True)
    for job, rel, full in renders():
        try:
            stat = os.stat(full)
        except FileNotFoundError:
            continue
        sig = f"{stat.st_size}:{int(stat.st_mtime)}"
        if rel.count("/") == 1:  # the job's own cut: re-send when it's marked FINAL
            sig += ":final" if is_final(job) else ":draft"
        if up["files"].get(rel) == sig or time.time() - stat.st_mtime < 20:  # done, or still being written
            continue
        digest = file_hash(full)
        if up["hashes"].get(digest) and up["hashes"][digest] != rel:  # same file copied elsewhere
            up["files"][rel] = sig
            save_uploads(up)
            continue
        info = probe(full)
        kind, source, shot, label = describe(job, rel)
        web = os.path.join(CACHE, "web.mp4")
        jpg = os.path.join(CACHE, "still.jpg")
        try:
            if not web_copy(full, web, info):
                log(f"upload skip (too big even small) {rel}")
                up["files"][rel] = sig
                save_uploads(up)
                continue
        except Exception as e:
            if stat.st_size > MAX_BYTES:
                log(f"upload skip {rel}: {e}")
                up["files"][rel] = sig
                save_uploads(up)
                continue
            web = full  # no ffmpeg: send the original if it's small enough
        params = {"id": rel, "kind": kind, "source": source, "job": job, "label": label,
                  "duration": info["duration"], "fps": info["fps"], "width": info["width"], "height": info["height"],
                  "rendered": dt.datetime.fromtimestamp(stat.st_mtime, dt.timezone.utc).isoformat()}
        if shot:
            params["shot"] = shot
        if web != full:  # the web copy is scaled; report its real size
            small = probe(web)
            params["width"], params["height"] = small["width"] or info["width"], small["height"] or info["height"]
        send_file(cfg, params, web, "video/mp4")
        try:
            still(full, jpg, info)
            send_file(cfg, {"id": rel[:-4] + ".jpg", "poster_for": rel}, jpg, "image/jpeg")
        except Exception as e:
            log(f"still failed {rel}: {e}")
        up["files"][rel] = sig
        up["hashes"][digest] = rel
        save_uploads(up)
        log(f"uploaded {rel} ({source})")


def uploader():
    up = load_uploads()
    while True:
        cfg = env()
        if cfg.get("WORKER_TOKEN") and cfg.get("UPLOAD_CLIPS", "1") != "0":
            try:
                upload_new(cfg, up)
            except Exception as e:
                log(f"upload error: {e}")
        time.sleep(15)


# ---------------------------------------------------------------- exports
# The dashboard editor queues "export with/without music". The Mac renders it from
# the full quality file into jobs/<job>/exports/, and the uploader then sends a copy.

export_q = queue.Queue()
export_seen = set()
export_updates = []
export_lock = threading.Lock()


def report(xid, status, result=None, error=None):
    with export_lock:
        export_updates.append({"id": xid, "status": status, "result": result, "error": error})


def has_audio(path):
    try:
        out = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", path], capture_output=True, text=True, timeout=20).stdout
        return bool(out.strip())
    except Exception:
        return False


def audio_len(path):
    try:
        out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path], capture_output=True, text=True, timeout=20).stdout
        return float(out.strip())
    except Exception:
        return 0.0


def fetch_song(cfg, pathname):
    from urllib.parse import urlencode
    os.makedirs(os.path.join(CACHE, "music"), exist_ok=True)
    ext = os.path.splitext(pathname)[1] or ".mp3"
    dst = os.path.join(CACHE, "music", hashlib.sha1(pathname.encode()).hexdigest() + ext)
    if os.path.exists(dst):
        return dst
    url = cfg.get("STUDIO_URL", "https://faceless-studio-sand.vercel.app").rstrip("/") + "/api/worker/media?" + urlencode({"p": pathname})
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {cfg['WORKER_TOKEN']}", "User-Agent": "studio-sync/1"})
    with urllib.request.urlopen(req, timeout=300) as r, open(dst + ".part", "wb") as f:
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)
    os.replace(dst + ".part", dst)
    return dst


def music_filter(st, dur, song_len, mix_original):
    """Same maths as the dashboard preview: the song plays from musicIn to musicOut, with fades."""
    at0 = float(st.get("songAt0", 0))
    a = max(float(st.get("musicIn", 0)), -at0, 0.0)
    end = st.get("musicOut")
    b = min(float(end) if end is not None else dur, dur, song_len - at0 if song_len else dur)
    if b - a < 0.05:
        raise ValueError("The song doesn't play anywhere in the video. Slide it so it overlaps.")
    fi = min(float(st.get("fadeIn", 0)), (b - a) / 2)
    fo = min(float(st.get("fadeOut", 0)), (b - a) / 2)
    vol = max(0.0, min(2.0, float(st.get("volume", 0.8))))
    f = f"[1:a]atrim=start={at0 + a:.3f}:end={at0 + b:.3f},asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,volume={vol:.3f}"
    if fi > 0:
        f += f",afade=t=in:st=0:d={fi:.3f}"
    if fo > 0:
        f += f",afade=t=out:st={b - a - fo:.3f}:d={fo:.3f}"
    ms = int(round(a * 1000))
    f += f",adelay={ms}|{ms},apad,atrim=end={dur:.3f}[m]"
    if mix_original:
        f += ";[0:a]aformat=sample_rates=48000:channel_layouts=stereo[o];[o][m]amix=inputs=2:duration=first:normalize=0[out]"
        return f, "[out]"
    return f, "[m]"


LYRIC_FADE = 0.35


def lyric_cards(lyrics, workdir):
    """Renders each timed lyric line to a full-frame transparent PNG with macOS text (lyric_card.swift).
    The words are only ever what Ashish pasted in the Editor. Returns [(png, start, end), ...]."""
    lines = [l for l in (lyrics or {}).get("lines", []) if (l.get("top") or l.get("bottom")) and l.get("end", 0) > l.get("start", 0)]
    if not lines:
        return []
    exe = os.path.join(HERE, "lyric_card")
    src = os.path.join(HERE, "lyric_card.swift")
    if not os.path.exists(exe) or os.path.getmtime(exe) < os.path.getmtime(src):
        subprocess.run(["swiftc", "-O", src, "-o", exe], check=True, capture_output=True, timeout=600)
    os.makedirs(workdir, exist_ok=True)
    job = os.path.join(workdir, "job.json")
    with open(job, "w", encoding="utf-8") as f:
        json.dump({"pos": (lyrics or {}).get("pos", "high"), "lines": [{"top": l.get("top", ""), "bottom": l.get("bottom", "")} for l in lines]}, f, ensure_ascii=False)
    subprocess.run([exe, job, workdir], check=True, capture_output=True, timeout=300)
    return [(os.path.join(workdir, f"line_{i:03d}.png"), float(l["start"]), float(l["end"])) for i, l in enumerate(lines)]


def lyric_filter(cards, first_input, dur):
    """Overlays the cards on [0:v], each fading in and out over its own span. Output label [v]."""
    parts, prev = [], "[0:v]"
    for i, (_, a, b) in enumerate(cards):
        a, b = max(0.0, a), min(dur, b)
        fd = min(LYRIC_FADE, (b - a) / 2)
        parts.append(f"[{first_input + i}:v]format=rgba,fade=t=in:st={a:.3f}:d={fd:.3f}:alpha=1,fade=t=out:st={b - fd:.3f}:d={fd:.3f}:alpha=1[l{i}]")
        out = "[v]" if i == len(cards) - 1 else f"[v{i}]"
        parts.append(f"{prev}[l{i}]overlay=0:0:enable='between(t,{a:.3f},{b:.3f})'{out}")
        prev = out
    return ";".join(parts)


def lyric_glow_frames(lyrics, workdir, dur):
    """Glow Lyrics: renders one transparent PNG per video frame with lyric_glow.swift (same look as the Editor preview).
    Words are only ever what Ashish pasted. Returns the ffmpeg input pattern, or None when there is nothing to draw."""
    lines = [l for l in (lyrics or {}).get("lines", []) if (l.get("top") or l.get("bottom")) and float(l.get("end", 0)) > float(l.get("start", 0))]
    if not lines:
        return None
    exe = os.path.join(HERE, "lyric_glow")
    src = os.path.join(HERE, "lyric_glow.swift")
    if not os.path.exists(exe) or os.path.getmtime(exe) < os.path.getmtime(src):
        subprocess.run(["swiftc", "-O", src, "-o", exe], check=True, capture_output=True, timeout=900)
    os.makedirs(workdir, exist_ok=True)
    job = os.path.join(workdir, "job.json")
    with open(job, "w", encoding="utf-8") as f:
        json.dump({"fps": 30, "duration": dur, "pos": (lyrics or {}).get("pos", "high"), "tint": (lyrics or {}).get("tint") or [255, 170, 120],
                   "lines": [{"top": l.get("top", ""), "bottom": l.get("bottom", ""), "start": float(l["start"]), "end": float(l["end"])} for l in lines]}, f, ensure_ascii=False)
    subprocess.run([exe, job, workdir], check=True, capture_output=True, timeout=3600)
    return os.path.join(workdir, "f%05d.png")


def render_export(cfg, x):
    clip = x["clipId"]
    src = os.path.join(JOBS, clip)
    if ".." in clip or not os.path.exists(src):
        raise ValueError("The full quality file isn't on the Mac anymore.")
    job = clip.split("/")[0]
    base = os.path.splitext(os.path.basename(clip))[0]
    outdir = os.path.join(JOBS, job, "exports")
    os.makedirs(outdir, exist_ok=True)
    stamp = dt.datetime.now().strftime("%m%d-%H%M%S")
    dur = probe(src)["duration"]
    if x.get("withMusic"):
        if not x.get("trackPath"):
            raise ValueError("That song was deleted from the library.")
        song = fetch_song(cfg, x["trackPath"])
        out = os.path.join(outdir, f"{base}_music_{stamp}.mp4")
        filt, label = music_filter(x.get("settings") or {}, dur, audio_len(song), has_audio(src))
        cmd = ["ffmpeg", "-y", "-v", "error", "-i", src, "-i", song, "-filter_complex", filt, "-map", "0:v:0", "-map", label,
               "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-t", f"{dur:.3f}", "-movflags", "+faststart", out + ".tmp.mp4"]
    else:
        out = os.path.join(outdir, f"{base}_nomusic_{stamp}.mp4")
        cmd = ["ffmpeg", "-y", "-v", "error", "-i", src, "-map", "0:v:0", "-map", "0:a?", "-c", "copy", "-movflags", "+faststart", out + ".tmp.mp4"]
    seq = lyric_glow_frames(x.get("lyrics"), os.path.join(outdir, f".lyrics_{stamp}"), dur) if x.get("lyrics") else None
    if seq:
        # Burn the glow lyrics in: the video is re-encoded, the audio handled as above.
        out = out.replace(".mp4", "_lyrics.mp4")
        n_in = 2 if x.get("withMusic") else 1
        pngs = ["-framerate", "30", "-i", seq]
        vf = f"[0:v][{n_in}:v]overlay=0:0:shortest=0[v]"
        if x.get("withMusic"):
            filt = filt + ";" + vf
            amap = ["-map", label]
        else:
            filt = vf
            amap = ["-map", "0:a?"]
        cmd = ["ffmpeg", "-y", "-v", "error", "-i", src] + (["-i", song] if x.get("withMusic") else []) + pngs + [
            "-filter_complex", filt, "-map", "[v]"] + amap + [
            "-c:v", "libx264", "-crf", "16", "-preset", "medium", "-pix_fmt", "yuv420p", "-r", "30",
            "-c:a", "aac", "-b:a", "192k", "-t", f"{dur:.3f}", "-movflags", "+faststart", out + ".tmp.mp4"]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=1800)
    if r.returncode != 0:
        raise ValueError("ffmpeg failed: " + (r.stderr.strip().splitlines() or ["unknown"])[-1][:300])
    os.replace(out + ".tmp.mp4", out)
    return os.path.relpath(out, JOBS)


def exporter():
    while True:
        x = export_q.get()
        cfg = env()
        try:
            report(x["id"], "running")
            rel = render_export(cfg, x)
            report(x["id"], "done", result=rel)
            log(f"export done {rel}")
        except Exception as e:
            report(x["id"], "error", error=str(e))
            log(f"export error {x.get('id')}: {e}")


def main():
    once = "--once" in sys.argv
    state = load_state()
    me = os.path.abspath(__file__)
    born = os.path.getmtime(me)
    if not once:
        threading.Thread(target=uploader, daemon=True).start()
        threading.Thread(target=exporter, daemon=True).start()
        threading.Thread(target=codex_worker, daemon=True).start()
        cfg0 = env()
        log(f"codex tool: {find_codex(cfg0) or 'not found'}")
        if cfg0.get("CODEX_FROM_DASHBOARD") == "1":
            retry_missed_codex(cfg0)
    while True:
        # Updated copy of this script dropped in? Restart into it.
        try:
            if os.path.getmtime(me) != born:
                log("script updated, restarting")
                os.execv(sys.executable, [sys.executable, me] + sys.argv[1:])
        except OSError:
            pass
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
