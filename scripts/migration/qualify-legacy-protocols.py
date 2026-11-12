#!/usr/bin/env python3
"""Run synthetic legacy Web/Capture tests on a disposable PostgreSQL cluster.

Reviewed server only; run as root with an explicit prepared archive and SHA-256.
No production database URLs/configuration are read. The cluster and tests run as
nobody, on a private Unix socket. Existing Python packages are used read-only;
this qualifies that deployed runtime, not a clean-machine dependency rebuild.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import pwd
import shutil
import signal
import subprocess
import tarfile
import tempfile
import time
import urllib.parse
import uuid
import xml.etree.ElementTree as ET

NODE = Path('/opt/lifeos-web/runtime/node-v24.21.0-linux-x64/bin/node')
PYTHON = Path('/usr/bin/python3.12')
SITE = Path('/opt/joyhouse-cloud/venv/lib/python3.12/site-packages')
RUNTIME_SOURCE = Path('/opt/joyhouse-cloud/runtime-protocol/joyhousebot')
CAPTURE = Path('/opt/joyhouse-cloud/staging/releases/2efe568d60b6')
PG = Path('/usr/lib/postgresql/16/bin')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('--sha256', required=True)
    parser.add_argument('--pytest-archive', type=Path, required=True)
    parser.add_argument('--pytest-sha256', required=True)
    parser.add_argument('--test-lock', type=Path, required=True)
    parser.add_argument('--lock-sha256', required=True)
    args = parser.parse_args()
    assert os.geteuid() == 0
    assert digest(args.archive) == args.sha256, 'Archive checksum mismatch'
    assert digest(args.pytest_archive) == args.pytest_sha256, 'Test tool checksum mismatch'
    assert digest(args.test_lock) == args.lock_sha256, 'Dependency lock checksum mismatch'
    for path in [NODE, PYTHON, SITE, RUNTIME_SOURCE, CAPTURE / 'tests/test_capture_inbox.py', PG / 'initdb']:
        assert path.exists(), f'Reviewed dependency missing: {path}'
    os.umask(0o077)
    root = Path(tempfile.mkdtemp(prefix='joyhouse-m0-protocol-', dir='/var/tmp'))
    evidence = Path('/var/backups/joyhouse-migration') / ('protocol-' + uuid.uuid4().hex[:12])
    evidence.mkdir(mode=0o700)
    user = pwd.getpwnam('nobody')
    report = {'status': 'running', 'checks': {}, 'archiveSha256': args.sha256,
              'pytestToolsSha256': args.pytest_sha256,
              'isolation': 'new PostgreSQL cluster, private Unix socket, nobody uid, synthetic data only',
              'evidenceDirectory': str(evidence)}
    started = time.monotonic()
    pg_started = False
    stage = 'prepare'

    def own(path):
        for item in [path, *path.rglob('*')]:
            assert not item.is_symlink(), 'No symlinks in test workspace'
            os.chown(item, user.pw_uid, user.pw_gid)

    env = {'PATH': f'{NODE.parent}:/usr/bin:/bin', 'HOME': str(root / 'home'),
           'TMPDIR': str(root / 'tmp'), 'LANG': 'C.UTF-8', 'PYTHONDONTWRITEBYTECODE': '1',
           'PYTEST_DISABLE_PLUGIN_AUTOLOAD': '1', 'npm_config_cache': str(root / 'npm-cache'),
           'PYTHONPATH': f'{root / "runtime-source"}:{root / "runtime-site"}'}

    def run(command, name, cwd=None, extra=None, timeout=180):
        log = evidence / (name + '.log')
        with log.open('wb') as stream:
            process = subprocess.Popen([str(x) for x in command], cwd=cwd or root,
                env={**env, **(extra or {})}, user=user.pw_uid, group=user.pw_gid,
                extra_groups=[], start_new_session=True, stdout=stream, stderr=stream)
            try:
                code = process.wait(timeout=timeout)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()
                raise RuntimeError(f'{name} timed out; see restricted diagnostic log') from None
            except BaseException:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()
                raise
            if code != 0:
                raise RuntimeError(f'{name} exited {code}; see restricted diagnostic log')
        return log

    try:
        web = root / 'web'
        web.mkdir()
        with tarfile.open(args.archive) as archive:
            assert all(member.isfile() or member.isdir() for member in archive.getmembers())
            assert all(not any(part.startswith('._') for part in Path(member.name).parts) for member in archive.getmembers()), 'Exclude macOS AppleDouble metadata when packing tests'
            archive.extractall(web, filter='data')
        provenance = json.loads((web / 'provenance.json').read_text())
        report['webSource'] = {k: v for k, v in provenance.items() if k != 'sourceFiles'}
        capture = root / 'capture'
        shutil.copytree(CAPTURE / 'src', capture / 'src', ignore=shutil.ignore_patterns('__pycache__', '*.pyc'))
        (capture / 'tests').mkdir()
        for name in ['__init__.py', 'support.py', 'test_capture_inbox.py']:
            shutil.copyfile(CAPTURE / 'tests' / name, capture / 'tests' / name)
        isolation_fixture = Path(__file__).with_name('capture-isolation-fixture.py')
        shutil.copyfile(isolation_fixture, capture / 'tests/test_capture_migration_isolation.py')
        report['additionalFixtureSha256'] = digest(isolation_fixture)
        # Protected deployment parents are not made accessible to the test uid.
        # Copy code/dependencies; PYTHONPATH does not execute deployment editable .pth files.
        shutil.copytree(SITE, root / 'runtime-site', ignore=shutil.ignore_patterns('__pycache__', '*.pyc', '*.pth'))
        shutil.copytree(RUNTIME_SOURCE, root / 'runtime-source/joyhousebot',
                        ignore=shutil.ignore_patterns('__pycache__', '*.pyc', '.env', '*.db', '*.sqlite'))
        for name in ['home', 'tmp', 'socket', 'testdeps']:
            (root / name).mkdir()
        with tarfile.open(args.pytest_archive) as archive:
            assert all(member.isfile() or member.isdir() for member in archive.getmembers())
            archive.extractall(root / 'testdeps', filter='data')
        shutil.copyfile(args.test_lock, web / 'package-lock.json')
        files = [{'path': str(p.relative_to(capture)), 'sha256': digest(p)}
                 for p in sorted(capture.rglob('*')) if p.is_file()]
        report['captureSource'] = {'release': CAPTURE.name, 'files': len(files),
            'sourceManifestSha256': hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest(),
            'testSha256': digest(capture / 'tests/test_capture_inbox.py')}
        (evidence / 'capture-source-manifest.json').write_text(json.dumps(files, indent=2))
        own(root)
        stage = 'test-dependencies'
        run([NODE, NODE.parent / '../lib/node_modules/npm/bin/npm-cli.js', 'ci',
             '--ignore-scripts', '--no-audit', '--no-fund'], 'vitest-install', cwd=web, timeout=240)
        shutil.copyfile(web / 'package-lock.json', evidence / 'web-test-package-lock.json')
        report['testDependencyLockSha256'] = digest(web / 'package-lock.json')
        runtime_log = run([PYTHON, '-S', '-c', 'import importlib.metadata as m,json; print(json.dumps({p:m.version(p) for p in ["fastapi","httpx","psycopg","joyhousebot"]}))'], 'python-runtime')
        report['captureRuntime'] = json.loads(runtime_log.read_text())
        stage = 'isolated-postgres'
        run([PG / 'initdb', '-D', root / 'pg', '-A', 'trust', '-U', 'm0test', '--no-locale', '-E', 'UTF8'], 'initdb')
        run([PG / 'pg_ctl', '-D', root / 'pg', '-l', root / 'postgres.log', '-o',
             f"-c listen_addresses='' -k {root / 'socket'}", '-w', 'start'], 'pg-start')
        pg_started = True
        for db in ['m0_web', 'm0_capture']:
            run([PG / 'createdb', '-h', root / 'socket', '-U', 'm0test', db], f'create-{db}')
        socket_query = urllib.parse.urlencode({'host': str(root / 'socket')})
        web_url = f'postgresql://m0test@/m0_web?{socket_query}'
        capture_url = f'postgresql://m0test@/m0_capture?{socket_query}'
        stage = 'web-tests'
        failures = []
        try:
            run([NODE, web / 'node_modules/vitest/vitest.mjs', 'run', 'web-lifeos.test.mjs', 'web-cloud.test.mjs',
                 '--maxWorkers=1', '--no-file-parallelism', '--reporter=default', '--reporter=json', '--outputFile.json=web-results.json'],
                'web-tests', cwd=web, extra={'LIFEOS_TEST_DATABASE_URL': web_url}, timeout=180)
            result = json.loads((web / 'web-results.json').read_text())
            report['checks']['web'] = {'passed': result['numPassedTests'], 'failed': result['numFailedTests'], 'skipped': result['numPendingTests']}
            assert result['success'] and result['numTotalTests'] == provenance['expectedTests']
            assert result['numPassedTests'] == result['numTotalTests']
            assert result['numPendingTests'] == 0 and result.get('numTodoTests', 0) == 0
        except Exception as error:
            failures.append(f'web: {error}')
        finally:
            if (web / 'web-results.json').exists():
                shutil.copyfile(web / 'web-results.json', evidence / 'web-results.json')
        stage = 'capture-tests'
        try:
            run([PYTHON, '-S', '-m', 'pytest', '-q', 'tests/test_capture_inbox.py', 'tests/test_capture_migration_isolation.py', '-p', 'no:cacheprovider',
                 '--junitxml=capture-results.xml'], 'capture-tests', cwd=capture,
                extra={'JOYHOUSE_CLOUD_TEST_POSTGRES_URL': capture_url,
                       'PYTHONPATH': f'{root / "testdeps"}:{capture / "src"}:{capture}:{env["PYTHONPATH"]}'}, timeout=180)
            suites = ET.parse(capture / 'capture-results.xml').getroot().findall('testsuite')
            totals = {key: sum(int(s.attrib.get(key, '0')) for s in suites) for key in ['tests', 'failures', 'errors', 'skipped']}
            report['checks']['capture'] = totals
            assert totals == {'tests': 2, 'failures': 0, 'errors': 0, 'skipped': 0}, totals
        except Exception as error:
            failures.append(f'capture: {error}')
        finally:
            if (capture / 'capture-results.xml').exists():
                shutil.copyfile(capture / 'capture-results.xml', evidence / 'capture-results.xml')
        assert not failures, failures
        report['status'] = 'passed'
    except Exception as error:
        report.update(status='failed', stage=stage, error=f'{type(error).__name__}: {error}')
    finally:
        try:
            if pg_started:
                run([PG / 'pg_ctl', '-D', root / 'pg', '-m', 'fast', '-w', 'stop'], 'pg-stop', timeout=30)
            shutil.rmtree(root)
            report['cleanup'] = 'passed'
        except Exception as error:
            report.update(status='failed', cleanup=f'{type(error).__name__}: {error}')
        report['seconds'] = round(time.monotonic() - started, 2)
        (evidence / 'report.json').write_text(json.dumps(report, indent=2) + '\n')
        print(json.dumps(report))
    return 0 if report['status'] == 'passed' else 1


if __name__ == '__main__':
    raise SystemExit(main())
