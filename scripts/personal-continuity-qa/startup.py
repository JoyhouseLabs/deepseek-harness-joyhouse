"""Smoke-test the normal desktop launcher in an isolated macOS account directory."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import tempfile
from threading import Thread
import time
import urllib.error
import urllib.request
from uuid import uuid4


class Assets(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def smoke(root, scratch):
    home = scratch / "home"
    home.mkdir(mode=0o700)
    harness_home = scratch / "dsh"
    harness_home.mkdir(mode=0o700)
    identity = "chat.joyhouse.qa.personal." + uuid4().hex
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Assets, directory=str(root / "apps/desktop/dist")))
    Thread(target=server.serve_forever, daemon=True).start()
    config = scratch / "tauri.conf.json"
    config.write_text(json.dumps({"identifier": identity, "build": {
        "beforeDevCommand": "", "devUrl": f"http://127.0.0.1:{server.server_port}"}}))
    env = {key: os.environ[key] for key in ("PATH", "TMPDIR", "LANG", "USER", "LOGNAME", "TERM", "SHELL",
           "__CF_USER_TEXT_ENCODING", "DEVELOPER_DIR", "SDKROOT", "PNPM_HOME") if key in os.environ}
    env.update(HOME=str(home), CFFIXED_USER_HOME=str(home), DSH_HOME=str(harness_home),
               JOYHOUSE_KNOWLEDGE_ROOT=str(scratch / "vault"), DO_NOT_TRACK="1",
               CARGO_HOME=os.environ.get("CARGO_HOME", str(Path.home()/".cargo")),
               RUSTUP_HOME=os.environ.get("RUSTUP_HOME", str(Path.home()/".rustup")),
               NPM_CONFIG_USERCONFIG=str(scratch/".npmrc"), npm_config_cache=str(scratch/"npm"))
    (scratch/".npmrc").write_text("ignore-scripts=true\nauto-install-peers=false\n")
    log = scratch / "launcher.log"
    with log.open("wb") as stream:
        proc = subprocess.Popen(["pnpm", "desktop:dev", "--no-watch", "--config", str(config)],
                                cwd=root, env=env, stdout=stream, stderr=subprocess.STDOUT, start_new_session=True)
        try:
            for _ in range(300):
                if proc.poll() is not None:
                    raise RuntimeError(f"Desktop exited before readiness ({proc.returncode})")
                output = re.sub(r"\x1b\[[0-9;]*[A-Za-z]", "", log.read_text(errors="replace"))
                marker = harness_home / ".harness.pid"
                if marker.exists() and "[Harness] health check passed: healthy - 200 OK" in output:
                    break
                time.sleep(1)
            else:
                raise RuntimeError("Desktop did not report authenticated frontend readiness")
            _, port = map(int, marker.read_text().splitlines())
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{port}/", timeout=3)
                raise AssertionError("Anonymous request unexpectedly succeeded")
            except urllib.error.HTTPError as error:
                assert error.code == 401
            plugin = json.loads((harness_home/"profiles/joyhouse/node_modules/@joyhouse/dsh-workbench/package.json").read_text())
            assert plugin["version"] == json.loads((root/"packages/joyhouse-dsh-workbench/package.json").read_text())["version"]
            return {"passed": True, "launcher": "pnpm desktop:dev", "authenticatedFrontendHealth": 200,
                    "anonymousRoot": 401, "installedWorkbench": plugin["version"]}
        finally:
            if proc.poll() is None:
                os.killpg(proc.pid, signal.SIGINT)
                try:
                    proc.wait(8)
                except subprocess.TimeoutExpired:
                    os.killpg(proc.pid, signal.SIGTERM)
                    proc.wait(5)
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    if sys.platform != "darwin":
        raise SystemExit("This smoke test requires macOS with an active graphical session.")
    root = Path(__file__).resolve().parents[2]
    assert (root / "apps/desktop/dist/index.html").is_file(), "Run pnpm check first"
    with tempfile.TemporaryDirectory(prefix="jh-personal-normal.", dir="/private/tmp") as folder:
        print(json.dumps(smoke(root, Path(folder))))
