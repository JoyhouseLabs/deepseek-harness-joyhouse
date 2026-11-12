#!/usr/bin/env python3
"""Boot restored legacy Web/library on unused loopback ports. No production credentials.

Run as root on the same reviewed server, with the completed M0 backup directory.
This does not perform OAuth, create a task, call a model, or change live routing.
"""
import argparse
import json
import os
from pathlib import Path
import pwd
import shutil
import socket
import subprocess
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
import uuid


def run(args, **kw):
    return subprocess.run(args, check=True, stderr=subprocess.PIPE, **kw)


def get(port, path):
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(f'http://127.0.0.1:{port}{path}', timeout=3) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, json.load(error)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('backup', type=Path)
    args = parser.parse_args()
    backup = args.backup.resolve(strict=True)
    assert backup.parent == Path('/var/backups/joyhouse-migration')
    report = json.loads((backup / 'report.json').read_text())
    assert report['status'] == 'database-and-file-restore-passed-service-boot-not-tested'
    os.umask(0o077)
    root = Path(tempfile.mkdtemp(prefix='joyhouse-m0-service-', dir='/var/tmp'))
    postgres = pwd.getpwnam('postgres')
    target = 'joyhouse_m0_' + uuid.uuid4().hex[:16]
    created = False
    processes = []
    result = {'checks': [], 'scope': 'restored legacy Web and library only; Capture boot excluded'}
    started = time.monotonic()
    try:
        with tarfile.open(backup / 'deployment.tar.gz') as archive:
            archive.extractall(root, filter='data')
        shutil.copytree(backup / 'restore', root / 'data')
        for path in [root, *root.rglob('*')]:
            os.chown(path, postgres.pw_uid, postgres.pw_gid)
        run(['runuser', '-u', 'postgres', '--', 'createdb', target], stdout=subprocess.DEVNULL)
        created = True
        with (backup / 'lifeos_web_prod.dump').open('rb') as stream:
            run(['runuser', '-u', 'postgres', '--', 'pg_restore', '--exit-on-error', '--no-owner',
                 '--no-privileges', '-d', target], stdin=stream, stdout=subprocess.DEVNULL)
        ids = run(['runuser', '-u', 'postgres', '--', 'psql', '-X', '-At', target,
                   '-c', 'SELECT id FROM web_accounts ORDER BY id'], stdout=subprocess.PIPE).stdout.decode().splitlines()
        workspaces = root / 'data/workspaces'
        actual = {p.parent.name for p in workspaces.glob('*/life.db')}
        result['identity_workspace_check'] = {'accounts': len(ids), 'workspaces': len(actual),
                                             'orphan_workspaces': len(actual - set(ids))}
        assert actual <= set(ids), 'Restored workspaces have unknown accounts'
        env = {'PATH': '/usr/bin:/bin', 'NODE_ENV': 'production',
               'LIFEOS_WEB_ORIGIN': 'https://migration.invalid',
               'LIFEOS_WEB_CSRF_KEY': uuid.uuid4().hex + uuid.uuid4().hex,
               'LIFEOS_WEB_DATABASE_URL': f'postgresql://postgres@localhost/{target}?host=/var/run/postgresql',
               'LIFEOS_WEB_WORKSPACES': str(workspaces),
               'LIFEOS_FITNESS_LIBRARY_ROOT': str(root / 'data/fitness-assets')}
        applications = [
            ('legacy-web', '/opt/lifeos-web/runtime/node-v24.21.0-linux-x64/bin/node',
             root / 'opt/lifeos-web/current', ['server/main.cjs'], '/api/health'),
            ('library', '/opt/joyhouse-library-sync/runtime/node',
             root / 'opt/joyhouse-library-sync/current', ['services/library-sync/cli.mjs', 'serve'], '/healthz')]
        for name, node, cwd, command, health in applications:
            with socket.socket() as sock:
                sock.bind(('127.0.0.1', 0))
                port = sock.getsockname()[1]
            process_env = dict(env, PORT=str(port), JOYHOUSE_SYNC_PORT=str(port),
                               JOYHOUSE_SYNC_HOST='127.0.0.1',
                               JOYHOUSE_SYNC_DB=str(root / 'data/library/library.sqlite'))
            with (root / (name + '.log')).open('wb') as log:
                process = subprocess.Popen([node, *command], cwd=cwd, env=process_env,
                    user=postgres.pw_uid, group=postgres.pw_gid, extra_groups=[],
                    stdout=log, stderr=log)
            processes.append(process)
            for attempt in range(60):
                assert process.poll() is None, f'{name} exited before health verification'
                try:
                    status, body = get(port, health)
                    assert status == 200
                    assert body.get('status') == 'ok' if name == 'legacy-web' else body.get('ok') is True
                    break
                except (OSError, ValueError):
                    time.sleep(0.2)
            else:
                raise TimeoutError('Restored health did not become ready')
            protected = '/api/lifeos/devices' if name == 'legacy-web' else '/v1/vaults/m0-fixture/manifest'
            denied, _ = get(port, protected)
            assert denied == 401, 'Anonymous access was not rejected'
            result['checks'].append({'service': name, 'health': status, 'anonymous_private_read': denied})
        result['status'] = 'passed'
    finally:
        for process in processes:
            if process.poll() is None:
                process.terminate()
                try:
                    process.wait(timeout=15)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
        if created:
            run(['runuser', '-u', 'postgres', '--', 'dropdb', target], stdout=subprocess.DEVNULL)
        shutil.rmtree(root)
        result['seconds'] = round(time.monotonic() - started, 2)
        (backup / 'service-smoke.json').write_text(json.dumps(result, indent=2) + '\n')
        print(json.dumps(result))


if __name__ == '__main__':
    main()
