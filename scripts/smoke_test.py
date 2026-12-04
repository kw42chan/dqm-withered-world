import json
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(r"C:\Users\curab\.gemini\antigravity\worktrees\darwin-personal-os\dqm_withered_world_revamp\Projects\dqm-withered-world")
env = {"PORT": "18766", "SYSTEMROOT": r"C:\Windows", "PATH": sys.executable}
import os
full_env = dict(os.environ)
full_env["PORT"] = "18766"

proc = subprocess.Popen(
    [sys.executable, str(ROOT / "server.py")],
    cwd=str(ROOT),
    env=full_env,
    stdout=subprocess.PIPE,
    stderr=subprocess.STDOUT,
    text=True,
)
try:
    time.sleep(1.2)
    base = "http://127.0.0.1:18766"
    for path, expect in [
        ("/", "DQM4 枯木國攻略百科"),
        ("/styles.css", "--p-accent: #b11226"),
        ("/app.js", "openBreedingTree"),
        ("/api/db", '"monsters"'),
    ]:
        req = urllib.request.Request(base + path)
        with urllib.request.urlopen(req, timeout=10) as r:
            body = r.read().decode("utf-8", "ignore")
            assert r.status == 200, f"{path} status {r.status}"
            assert expect in body, f"{path} missing {expect}"
            print(f"PASS GET {path} -> 200 ({len(body)} chars)")

    # Verify DB integrity
    with urllib.request.urlopen(base + "/api/db", timeout=10) as r:
        db = json.loads(r.read().decode("utf-8"))
        c = db["meta"]["counts"]
        assert c["monsters"] == 580, c
        assert c["recipes"] == 850, c
        assert c["talents"] == 317, c
        assert c["abilities"] == 225, c
        assert c["traits"] == 225, c
        assert c["items"] == 209, c
        assert c["maps"] == 36, c
        assert c["pins"] == 1471, c
        print("PASS DB COUNTS:", c)
finally:
    proc.terminate()
    proc.wait(timeout=5)
print("ALL SMOKE CHECKS PASSED")
