"""Daily publish: take one page off the queue, build, check, commit, push, verify.

Run:  PYTHONUTF8=1 python scripts/publish_daily.py [--force] [--dry]
  --force  ignore the once-per-day guard (used by the mock runs)
  --dry    do everything except commit and push

Exit 0 on success or on a deliberate skip, 1 when the gate or the push failed.

The queue holds fully written pages. When it runs empty this script stops
publishing and says so, rather than generating variants of existing pages from
a template: scaled near-duplicate content is the most common reason an AdSense
application is rejected, so an empty queue is a refill task, not a licence to
pad the site.
"""
import argparse
import json
import subprocess
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
QUEUE = CONTENT / "queue.json"
STATE = ROOT / "state" / "publish_state.json"
LOGS = ROOT / "logs"
DRIVE_LOGS = Path(r"G:\내 드라이브\AI_협업\자동수익_툴사이트\일일로그")
FOLDER = {"calculator": "calculators", "tool": "tools", "guide": "guides", "page": "pages"}
LIVE_POLL_SECONDS = 300
LIVE_POLL_EVERY = 30

log = {"startedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"), "steps": []}


def step(name, status, detail=""):
    log["steps"].append({"step": name, "status": status, "detail": detail})
    print(f"[{status:8}] {name}" + (f"  {detail}" if detail else ""))


def load(path, default):
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    return default


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    # Line endings are pinned to LF so a run from a different machine does not
    # rewrite every line of queue.json, the state file and the log.
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write(text)


def run(cmd, **kw):
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True,
                          encoding="utf-8", errors="replace", **kw)


def python_script(name, *args):
    return run([sys.executable, str(ROOT / "scripts" / name), *args],
               env={**__import__("os").environ, "PYTHONUTF8": "1", "PYTHONIOENCODING": "utf-8"})


def already_live(slug, kind):
    """True when the site already carries this slug. Two independent signals:
    the content JSON the build reads, and sitemap.xml, which is what actually
    went out. Either one means publishing it again would be a duplicate."""
    if (CONTENT / FOLDER[kind] / f"{slug}.json").exists():
        return True
    sitemap = ROOT / "sitemap.xml"
    if sitemap.exists() and f"/{slug}/</loc>" in sitemap.read_text(encoding="utf-8"):
        return True
    return False


def live_ok(url):
    deadline = time.time() + LIVE_POLL_SECONDS
    last = ""
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=20) as r:
                if r.status == 200:
                    return True, "200"
                last = str(r.status)
        except urllib.error.HTTPError as e:
            last = str(e.code)
        except Exception as e:  # network blip, keep polling
            last = type(e).__name__
        time.sleep(LIVE_POLL_EVERY)
    return False, last or "timeout"


def finish(state, status, code):
    log["finishedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
    log["status"] = status
    LOGS.mkdir(parents=True, exist_ok=True)
    save(LOGS / f"{date.today().isoformat()}.json", log)
    save(STATE, state)
    write_drive_summary(status)
    print(f"\nSTATUS: {status}")
    return code


def write_drive_summary(status):
    """Human-readable copy of the run for the Drive folder. Optional: a missing
    or unmounted drive must not fail the publish."""
    if sys.platform != "win32":
        # On another OS the G: path would be created as a literal folder inside
        # the repo and swept into the commit, so skip it entirely.
        step("drive log", "skipped", "only written from the Windows machine")
        return
    try:
        DRIVE_LOGS.mkdir(parents=True, exist_ok=True)
        lines = [f"# {date.today().isoformat()} ToolSite daily publish", "",
                 f"- status: {status}", f"- started: {log['startedAt']}", ""]
        for s in log["steps"]:
            lines.append(f"- [{s['status']}] {s['step']}" + (f" - {s['detail']}" if s['detail'] else ""))
        (DRIVE_LOGS / f"{date.today().isoformat()}.md").write_text(
            "\n".join(lines) + "\n", encoding="utf-8")
        step("drive log", "ok", str(DRIVE_LOGS / f"{date.today().isoformat()}.md"))
    except OSError as e:
        step("drive log", "skipped", f"{type(e).__name__}: {e}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--dry", action="store_true")
    args = ap.parse_args()

    site = json.loads((CONTENT / "site.json").read_text(encoding="utf-8"))
    state = load(STATE, {"lastRunDate": None, "lastSlug": None, "failures": 0, "failing": False})
    today = date.today().isoformat()

    if state.get("lastRunDate") == today and not args.force:
        step("daily guard", "skipped", f"already published on {today}")
        return finish(state, "skipped", 0)

    # ---- sync first: a page pushed from another machine or an earlier manual
    # commit must be visible here, or this run republishes it as a duplicate.
    r = run(["git", "-c", "rebase.autoStash=true", "pull", "--rebase", "origin", "main"])
    if r.returncode != 0:
        step("sync", "fail", (r.stdout + r.stderr).strip()[-300:])
        return finish(state, "sync_failed", 1)
    step("sync", "ok", r.stdout.strip().splitlines()[-1] if r.stdout.strip() else "up to date")

    # ---- queue
    queue = load(QUEUE, {"items": []})
    pending = [i for i in queue["items"] if i.get("status") == "pending"]
    if not pending:
        step("queue", "empty", "no pending items; refill content/queue.json before the next run")
        state["queueEmpty"] = True
        return finish(state, "queue_empty", 0)

    # Already-live slugs are retired silently and the run moves to the next item,
    # rather than spending the day's publish on a page the site already carries.
    item = None
    for cand in pending:
        slug = cand["page"]["slug"]
        if already_live(slug, cand["page"].get("type", "guide")):
            step("dedupe", "ok", f"/{slug}/ already on the site; queue item marked done")
            cand["status"] = "done"
            cand.setdefault("note", "retired by dedupe: page already published")
            continue
        item = cand
        break
    save(QUEUE, queue)
    if item is None:
        step("queue", "empty", "every pending item is already live; refill content/queue.json")
        state["queueEmpty"] = True
        return finish(state, "queue_empty", 0)

    page = item["page"]
    slug = page["slug"]
    kind = page.get("type", "guide")
    left = sum(1 for i in queue["items"] if i.get("status") == "pending") - 1
    step("queue", "ok", f"next page /{slug}/ ({kind}), {left} left after this")

    # A queued page carries the date written when the queue was prepared, which
    # can be days ahead of the run that publishes it. The site should show when
    # the page actually went live, so stamp the run date here rather than
    # letting a future date reach the visible byline and the Article schema.
    page["date"] = page["updated"] = today

    target = CONTENT / FOLDER[kind] / f"{slug}.json"
    save(target, page)
    step("write content", "ok", str(target.relative_to(ROOT)))

    # ---- build
    r = python_script("build.py")
    if r.returncode != 0:
        step("build", "fail", r.stderr.strip()[-400:])
        target.unlink(missing_ok=True)
        state["failures"] = state.get("failures", 0) + 1
        return finish(state, "build_failed", 1)
    step("build", "ok", r.stdout.strip().replace("\n", " | "))

    # ---- calculator tests when the engine is involved
    if kind == "calculator" or item.get("usesEngine") or page.get("usesEngine"):
        r = python_script("test_calc.py")
        if r.returncode != 0:
            step("test_calc", "fail", r.stdout.strip()[-400:])
            reject(target, slug, "test_calc failed")
            state["failures"] = state.get("failures", 0) + 1
            return finish(state, "tests_failed", 1)
        step("test_calc", "ok", r.stdout.strip().splitlines()[-1] if r.stdout.strip() else "")

    # ---- quality gate
    r = python_script("check_site.py")
    gate_tail = [ln for ln in r.stdout.splitlines() if ln.startswith(("FAIL", "RESULT"))]
    if r.returncode != 0:
        step("check_site", "fail", " | ".join(gate_tail[:6]))
        reject(target, slug, "check_site FAIL")
        python_script("build.py")
        state["failures"] = state.get("failures", 0) + 1
        return finish(state, "gate_failed", 1)
    step("check_site", "ok", gate_tail[-1] if gate_tail else "")

    # ---- do not keep pushing a site that failed three times today
    if state.get("failing"):
        step("push", "skipped", "state.failing is set; built locally but not pushed. "
                                "Needs a look from the operator.")
        item["status"] = "built_not_pushed"
        save(QUEUE, queue)
        return finish(state, "built_not_pushed", 0)

    if args.dry:
        # Put the working tree back as it was, or the next real run would see the
        # page already present and mark it published without pushing anything.
        target.unlink(missing_ok=True)
        python_script("build.py")
        step("commit", "skipped", "--dry; generated page removed and site rebuilt")
        item["status"] = "pending"
        save(QUEUE, queue)
        return finish(state, "dry_run", 0)

    # ---- commit and push
    run(["git", "add", "-A"])
    msg = f"content: add {slug} ({today})"
    r = run(["git", "commit", "-m", msg])
    if r.returncode != 0 and "nothing to commit" not in (r.stdout + r.stderr):
        step("commit", "fail", (r.stdout + r.stderr).strip()[-300:])
        return finish(state, "commit_failed", 1)
    sha = run(["git", "rev-parse", "--short", "HEAD"]).stdout.strip()
    step("commit", "ok", f"{sha} {msg}")

    r = run(["git", "push", "origin", "main"])
    if r.returncode != 0:
        step("push", "retry", "pulling with rebase once")
        if run(["git", "pull", "--rebase", "origin", "main"]).returncode != 0:
            step("push", "fail", "rebase failed; stopping without force")
            state["failures"] = state.get("failures", 0) + 1
            state["failing"] = state["failures"] >= 3
            return finish(state, "push_failed", 1)
        r = run(["git", "push", "origin", "main"])
        if r.returncode != 0:
            step("push", "fail", (r.stdout + r.stderr).strip()[-300:])
            state["failures"] = state.get("failures", 0) + 1
            state["failing"] = state["failures"] >= 3
            return finish(state, "push_failed", 1)
    step("push", "ok", "origin main")

    # ---- live check
    url = f"{site['siteUrl']}/{slug}/"
    time.sleep(60)
    good, detail = live_ok(url)
    step("live", "ok" if good else "pending", f"{url} -> {detail}")

    item["status"] = "done"
    item["publishedAt"] = today
    item["commit"] = sha
    save(QUEUE, queue)
    state.update({"lastRunDate": today, "lastSlug": slug, "lastCommit": sha,
                  "failures": 0, "failing": False, "queueEmpty": False,
                  "lastLive": "deployed" if good else "pushOK_livePending"})
    return finish(state, "deployed" if good else "pushOK_livePending", 0)


def reject(target, slug, why):
    """Move a page that failed the gate out of the build input."""
    rejected = CONTENT / "rejected"
    rejected.mkdir(parents=True, exist_ok=True)
    if target.exists():
        target.replace(rejected / f"{date.today().isoformat()}_{slug}.json")
    step("reject", "ok", f"{why}; moved to content/rejected/")


if __name__ == "__main__":
    sys.exit(main())
