#!/usr/bin/env python3
"""Recover shared auth/WeChat and Redis in disposable Linux namespaces.

Reviewed production host only. --execute takes a private Redis replication
snapshot, copies deployed code/dependencies, and restores verified PG dumps.
No production configuration is loaded into the test applications. Network,
mount and PID namespaces contain background jobs and all owned processes.
This is existing-runtime recovery, not a fresh dependency rebuild or OAuth test.
"""
import argparse
import collections
import hashlib
import http.client
import json
import os
from pathlib import Path
import pwd
import secrets
import shutil
import signal
import subprocess
import sys
import tarfile
import tempfile
import time
import uuid

BACKUPS = Path('/var/backups/joyhouse-migration')
SHARED = BACKUPS / 'm0-shared-20261112T040626Z-02895ae0'
DUMPS = {
    'joyhouse': ('a368954e99b7dd2a7c2dcba130dab6c9c98deecf346de849b8198735d4a311c3', 216),
    'smartstudy': ('3e8e0bbb497750c59768c7ed82afee804d590781b1254b3867991f21bcf57e31', 183),
}
SOURCES = {
    'auth': Path('/deploy/joyhouselabs/backend'),
    'wechat': Path('/opt/smart-study/apps/api'),
}
UNITS = ['joyhouselabs-backend.service', 'smart-study-api.service',
         'joyhouse-cloud.service', 'joyhouse-cloud-capture.service']
PG = Path('/usr/lib/postgresql/16/bin')
PYTHON = '/usr/bin/python3.12'


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def manifest(path):
    files = [{'path': str(p.relative_to(path)), 'sha256': digest(p)}
             for p in sorted(path.rglob('*')) if p.is_file()]
    return files, hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest()


def restricted_run(command, log, **kwargs):
    with log.open('wb') as stream:
        result = subprocess.run([str(x) for x in command], stdout=stream,
                                stderr=stream, timeout=kwargs.pop('timeout', 180), **kwargs)
    if result.returncode:
        raise RuntimeError(f'{log.stem} failed; inspect restricted log')
    return log


def production_states():
    return {unit: subprocess.run(['systemctl', 'is-active', unit],
            capture_output=True, text=True, timeout=10).stdout.strip() for unit in UNITS}


def outer():
    assert os.geteuid() == 0 and Path('/deploy/joyhouselabs/backend/app/main.py').is_file()
    assert shutil.disk_usage('/var/tmp').free > 4 * 1024**3, 'Need 4 GiB free space'
    os.umask(0o077)
    evidence = BACKUPS / ('shared-runtime-' + uuid.uuid4().hex[:12])
    evidence.mkdir(mode=0o700)
    root = Path(tempfile.mkdtemp(prefix='joyhouse-m0-shared-', dir='/var/tmp'))
    report = {'status': 'running', 'evidenceDirectory': str(evidence),
              'scope': 'restored auth/WeChat boot, anonymous denial, app DB/cache probes and Redis restart integrity',
              'limitations': ['copied deployed dependencies, not a clean-machine rebuild',
                  'no real OAuth, messaging, LLM, device reconnect or Market service recovery',
                  'sequential PG/Redis snapshots, not a cross-service atomic backup',
                  'synthetic configuration and temporary superuser DB role; production role/key parity not tested'],
              'productionBefore': production_states(), 'sources': {}}
    started = time.monotonic()
    stage = 'prepare'
    try:
        assert all(x == 'active' for x in report['productionBefore'].values())
        # An unused numeric uid is temporary; no account or production ACL is changed.
        occupied = {entry.pw_uid for entry in pwd.getpwall()}
        occupied.update(p.stat().st_uid for p in Path('/proc').iterdir() if p.name.isdigit())
        uid = next(x for x in range(52000, 62000) if x not in occupied)
        shutil.copyfile(__file__, evidence / 'qualify-shared-recovery.py')
        for db, (expected, _) in DUMPS.items():
            assert digest(SHARED / f'{db}.dump') == expected, 'Shared dump digest mismatch'
            shutil.copyfile(SHARED / f'{db}.dump', root / f'{db}.dump')
        for name, source in SOURCES.items():
            target = root / name
            shutil.copytree(source / 'app', target / 'app',
                ignore=shutil.ignore_patterns('__pycache__', '*.pyc', '.env', '*.db', '*.sqlite*'))
            files, checksum = manifest(target / 'app')
            (evidence / f'{name}-source-manifest.json').write_text(json.dumps(files, indent=2))
            with tarfile.open(evidence / f'{name}-source.tar.gz', 'w:gz') as archive:
                archive.add(target / 'app', arcname='app')
            report['sources'][name] = {'files': len(files), 'manifestSha256': checksum,
                'sourceArchiveSha256': digest(evidence / f'{name}-source.tar.gz')}
            shutil.copytree(source / '.venv/lib/python3.12/site-packages', target / 'site',
                ignore=shutil.ignore_patterns('__pycache__', '*.pyc', '*.pth'))
            # Record a complete dependency file manifest privately, not user/environment data.
            dependencies, dependency_sha = manifest(target / 'site')
            (evidence / f'{name}-dependency-manifest.json').write_text(json.dumps(dependencies))
            report['sources'][name]['dependencyManifestSha256'] = dependency_sha
        stage = 'redis-snapshot'
        restricted_run(['redis-cli', '-h', '127.0.0.1', '-p', '6379', '--rdb', evidence / 'redis.rdb'],
                       evidence / 'redis-backup.log')
        restricted_run(['redis-check-rdb', evidence / 'redis.rdb'], evidence / 'redis-check.log')
        assert 'Checksum OK' in (evidence / 'redis-check.log').read_text(), 'RDB checksum not verified'
        report['redisSnapshot'] = {'bytes': (evidence / 'redis.rdb').stat().st_size,
                                  'sha256': digest(evidence / 'redis.rdb'), 'checksum': 'passed'}
        (root / 'redis').mkdir()
        shutil.copyfile(evidence / 'redis.rdb', root / 'redis/dump.rdb')
        for name in ['home', 'tmp', 'socket']:
            (root / name).mkdir()
        for item in [root, *root.rglob('*')]:
            assert not item.is_symlink(), 'Symlinks are not allowed in the disposable workspace'
            os.chown(item, uid, uid)
        stage = 'namespace-recovery'
        # --mount-proc is private because --mount and private propagation are explicit.
        # Killing the namespace init tears down its descendants, including PG workers.
        try:
            restricted_run(['unshare', '--mount', '--propagation', 'private', '--net', '--pid',
                '--fork', '--mount-proc', '--kill-child=KILL', PYTHON, '-S',
                evidence / 'qualify-shared-recovery.py', '--inner', str(root), str(evidence), str(uid)],
                evidence / 'namespace.log', timeout=420,
                env={'PATH': '/usr/sbin:/usr/bin:/sbin:/bin', 'LANG': 'C.UTF-8'})
        finally:
            if (evidence / 'inner-report.json').exists():
                report['recovery'] = json.loads((evidence / 'inner-report.json').read_text())
        assert report['recovery']['status'] == 'passed'
        report['status'] = 'passed-with-stated-scope'
    except Exception as error:
        report.update(status='failed', stage=stage, error=f'{type(error).__name__}: {error}')
    finally:
        # The PID namespace is gone before deletion, even after an inner failure.
        shutil.rmtree(root)
        report['cleanup'] = 'namespace processes terminated; temporary restored databases/files removed'
        report['productionAfter'] = production_states()
        if report['productionAfter'] != report['productionBefore']:
            report.update(status='failed', productionCheck='service states changed')
        report['seconds'] = round(time.monotonic() - started, 2)
        (evidence / 'report.json').write_text(json.dumps(report, indent=2) + '\n')
        print(json.dumps(report))
    return 0 if report['status'] == 'passed-with-stated-scope' else 1


def inner(root, evidence, uid):
    assert os.geteuid() == 0 and Path('/proc/1/cmdline').read_bytes().find(b'--inner') >= 0
    os.umask(0o077)
    restricted_run(['ip', 'link', 'set', 'lo', 'up'], evidence / 'loopback.log')
    links = json.loads(subprocess.check_output(['ip', '-j', 'link']))
    assert [link['ifname'] for link in links] == ['lo'], 'Non-loopback network exists'
    assert subprocess.check_output(['ip', 'route', 'show', 'default']).strip() == b''
    # Hide production Unix sockets. Private copies use /var/tmp paths and namespace TCP.
    restricted_run(['mount', '-t', 'tmpfs', '-o', 'mode=755', 'tmpfs', '/run'], evidence / 'mask-run.log')
    # initdb resolves its uid through NSS. Supply a namespace-local identity rather
    # than creating a host account or sharing the uid of a production process.
    for name, entry in {
        'passwd': f'm0restore_{uid}:x:{uid}:{uid}:Recovery drill:{root / "home"}:/usr/sbin/nologin',
        'group': f'm0restore_{uid}:x:{uid}:',
    }.items():
        local = evidence / f'namespace-{name}'
        local.write_text(Path('/etc', name).read_text().rstrip('\n') + '\n' + entry + '\n')
        local.chmod(0o644)
        restricted_run(['mount', '--bind', local, '/etc/' + name], evidence / f'mount-{name}.log')
    report = {'status': 'running', 'isolation': 'private network/mount/PID namespaces; loopback only; /run masked; unused numeric uid; no production env',
              'postgres': {}, 'services': {}}
    env = {'PATH': '/usr/bin:/bin', 'HOME': str(root / 'home'), 'TMPDIR': str(root / 'tmp'),
           'LANG': 'C.UTF-8', 'PYTHONDONTWRITEBYTECODE': '1'}
    processes = []
    stage = 'postgres'

    def run(command, name, cwd=None, extra=None, timeout=120):
        return restricted_run(command, evidence / f'{name}.log', cwd=cwd or root,
            env={**env, **(extra or {})}, user=uid, group=uid, extra_groups=[], timeout=timeout)

    def launch(command, name, cwd=None, extra=None):
        with (evidence / f'{name}.log').open('wb') as output:
            process = subprocess.Popen([str(x) for x in command], cwd=cwd or root,
                env={**env, **(extra or {})}, user=uid, group=uid, extra_groups=[],
                stdout=output, stderr=output, start_new_session=True)
        processes.append(process)
        return process

    def stop(process):
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(timeout=15)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait()

    def sql(db, statement):
        log = run([PG / 'psql', '-h', '127.0.0.1', '-p', '15432', '-U', 'm0restore',
                   '-d', db, '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-c', statement], 'query-' + db)
        return int(log.read_text().strip())

    try:
        run([PG / 'initdb', '-D', root / 'pg', '-A', 'trust', '-U', 'm0restore', '--no-locale', '-E', 'UTF8'], 'initdb')
        run([PG / 'pg_ctl', '-D', root / 'pg', '-l', root / 'pg.log', '-o',
             f'-h 127.0.0.1 -p 15432 -k {root / "socket"}', '-w', 'start'], 'pg-start')
        for db, (checksum, expected_tables) in DUMPS.items():
            assert digest(root / f'{db}.dump') == checksum
            run([PG / 'createdb', '-h', '127.0.0.1', '-p', '15432', '-U', 'm0restore', db], 'create-' + db)
            run([PG / 'pg_restore', '-h', '127.0.0.1', '-p', '15432', '-U', 'm0restore', '-d', db,
                 '--exit-on-error', '--no-owner', '--no-privileges', root / f'{db}.dump'], 'restore-' + db)
            tables = sql(db, "SELECT count(*) FROM pg_tables WHERE schemaname='public'")
            invalid = sql(db, "SELECT count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated")
            assert tables == expected_tables and invalid == 0
            report['postgres'][db] = {'tables': tables, 'unvalidatedConstraints': invalid, 'dumpSha256': checksum}
        stage = 'redis'
        sys.path.insert(0, str(root / 'auth/site'))
        import redis

        def start_redis():
            process = launch(['redis-server', '--bind', '127.0.0.1', '--port', '16379',
                '--dir', root / 'redis', '--dbfilename', 'dump.rdb', '--appendonly', 'no', '--save', ''],
                'redis-' + str(len(processes)))
            client = redis.Redis(port=16379, socket_timeout=5, socket_connect_timeout=2)
            for _ in range(100):
                try:
                    assert client.ping()
                    return process, client
                except redis.exceptions.RedisError:
                    if process.poll() is not None:
                        raise RuntimeError('Restored Redis exited; inspect restricted log')
                    time.sleep(.1)
            raise RuntimeError('Restored Redis startup timed out')

        process, client = start_redis()
        dbs = sorted(int(k[2:]) for k in client.info('keyspace'))
        before = redis_fingerprints(redis, dbs)
        # Only the restored instance is saved/restarted. Never issue SAVE to production.
        client.save()
        stop(process)
        process, client = start_redis()
        after = redis_fingerprints(redis, dbs)
        now = int(time.time() * 1000)
        legitimate_expirations = 0
        for key, entry in before.items():
            if key not in after:
                assert 0 < entry['expires'] <= now, 'Non-expired Redis key disappeared'
                legitimate_expirations += 1
            else:
                assert after[key] == entry, 'Redis value/type/absolute expiry changed after restart'
        assert set(after) <= set(before), 'Unexpected Redis keys after restart'
        counts = collections.Counter(key.split(':', 1)[0] for key in after)
        types = collections.Counter(entry['type'] for entry in after.values())
        report['redis'] = {'version': client.info('server')['redis_version'],
            'loadedKeys': len(before), 'keysAfterRestart': len(after),
            'expiredDuringCheck': legitimate_expirations, 'keysByDatabaseAfterRestart': dict(counts),
            'types': dict(types), 'valueTypeAbsoluteExpiryComparison': 'passed',
            'streamConsumerGroups': 'verified zero; nonempty groups require a separate verifier',
            'beforeSha256': hashlib.sha256(json.dumps(before, sort_keys=True).encode()).hexdigest(),
            'afterSha256': hashlib.sha256(json.dumps(after, sort_keys=True).encode()).hexdigest()}
        # No fingerprints, keys or values are exported. Only aggregate hashes/counts.
        for index, name in enumerate(SOURCES):
            stage = name
            target = root / name
            db, driver, redis_db = ('joyhouse', 'asyncpg', 0) if name == 'auth' else ('smartstudy', 'psycopg', 3)
            settings = {'PYTHONPATH': f'{target}:{target / "site"}',
                'DATABASE_URL': f'postgresql+{driver}://m0restore@127.0.0.1:15432/{db}',
                'REDIS_URL': f'redis://127.0.0.1:16379/{redis_db}',
                'UPLOAD_DIR': str(target / 'uploads'), 'JWT_SECRET_KEY': secrets.token_hex(32),
                'JWT_SECRET': secrets.token_hex(32), 'ADMIN_BOOTSTRAP_USERNAME': 'm0-recovery-admin',
                'ADMIN_BOOTSTRAP_PASSWORD': secrets.token_hex(32), 'SESSION_TIMEOUT_CHECK_INTERVAL': '3600',
                'APP_ENV': 'test', 'DEBUG': 'false', 'LLM_PROVIDER': 'mock'}
            service = None
            try:
                runtime_log = run([PYTHON, '-S', '-c',
                    'import json,importlib.metadata as m; print(json.dumps({p:m.version(p) for p in ["fastapi","uvicorn","sqlalchemy","redis"]}))'],
                    name + '-versions', cwd=target, extra=settings)
                versions = json.loads(runtime_log.read_text())
                probe_log = run([PYTHON, '-S', '-c', APP_PROBE_AUTH if name == 'auth' else APP_PROBE_WECHAT],
                    name + '-dependencies', cwd=target, extra=settings)
                # Frameworks can emit log lines: the explicit marker holds only aggregates.
                marker = next(line[9:] for line in probe_log.read_text().splitlines() if line.startswith('M0_PROBE='))
                probe = json.loads(marker)
                assert probe['tables'] == DUMPS[db][1] and probe['cachePing'] is True
                port = 18000 + index
                service = launch([PYTHON, '-S', '-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1',
                                  '--port', str(port)], name + '-server', cwd=target, extra=settings)
                health = '/healthz' if name == 'auth' else '/api/v1/health'
                status = None
                for _ in range(150):
                    if service.poll() is not None:
                        raise RuntimeError('Service exited before health; inspect restricted log')
                    try:
                        status = http_status(port, health)
                        if status == 200:
                            break
                    except OSError:
                        pass
                    time.sleep(.2)
                assert status == 200, 'Restored service health did not become 200'
                denied = http_status(port, '/api/v1/auth/me')
                assert denied in (401, 403), 'Anonymous identity endpoint was not denied'
                report['services'][name] = {'status': 'passed', 'healthStatus': status,
                    'anonymousIdentityStatus': denied, 'appDependencyProbe': probe, 'runtime': versions}
            except Exception as error:
                report['services'][name] = {'status': 'failed', 'error': f'{type(error).__name__}: {error}'}
            finally:
                if service:
                    stop(service)
        assert all(value['status'] == 'passed' for value in report['services'].values()), 'One or more restored services failed'
        report['status'] = 'passed'
    except Exception as error:
        report.update(status='failed', stage=stage, error=f'{type(error).__name__}: {error}')
    finally:
        for process in reversed(processes):
            stop(process)
        if (root / 'pg/postmaster.pid').exists():
            run([PG / 'pg_ctl', '-D', root / 'pg', '-m', 'fast', '-w', 'stop'], 'pg-stop', timeout=30)
        (evidence / 'inner-report.json').write_text(json.dumps(report, indent=2) + '\n')
    return 0 if report['status'] == 'passed' else 1


def http_status(port, path):
    connection = http.client.HTTPConnection('127.0.0.1', port, timeout=3)
    try:
        connection.request('GET', path)
        response = connection.getresponse()
        response.read()  # Never log identity payloads.
        return response.status
    finally:
        connection.close()


def redis_fingerprints(redis_module, dbs):
    """Canonical value hashes with atomic type/value/expiry reads; no key/value output."""
    result = {}
    script = """
local kind = redis.call('TYPE', KEYS[1]).ok
if kind == 'none' then return {kind} end
if kind == 'stream' then
    local groups = redis.call('XINFO', 'GROUPS', KEYS[1])
    if #groups > 0 then return {'unsupported-stream-groups'} end
    local info = redis.call('XINFO', 'STREAM', KEYS[1])
    local fields = {}
    for i=1,#info,2 do fields[info[i]] = info[i+1] end
    local metadata = {}
    for _,field in ipairs({'length','last-generated-id','max-deleted-entry-id','entries-added','recorded-first-entry-id'}) do
        if fields[field] ~= nil then table.insert(metadata, {field, fields[field]}) end
    end
    return {kind, {redis.call('XRANGE', KEYS[1], '-', '+'), metadata}, redis.call('PEXPIRETIME', KEYS[1])}
end
local commands = {string='GET',hash='HGETALL',list='LRANGE',set='SMEMBERS',zset='ZRANGE'}
local command = commands[kind]
if not command then return {'unsupported'} end
local value
if kind == 'list' then value = redis.call(command, KEYS[1], 0, -1)
elseif kind == 'zset' then value = redis.call(command, KEYS[1], 0, -1, 'WITHSCORES')
else value = redis.call(command, KEYS[1]) end
return {kind, value, redis.call('PEXPIRETIME', KEYS[1])}
"""
    for db in dbs:
        client = redis_module.Redis(port=16379, db=db, socket_timeout=10)
        for key in client.scan_iter(count=500):
            entry = client.eval(script, 1, key)
            kind = entry[0].decode()
            if kind == 'none':
                continue
            assert not kind.startswith('unsupported'), 'Redis type/group state needs a dedicated canonical verifier'
            value, expires = entry[1:]
            if kind == 'hash':
                value = sorted(zip(value[::2], value[1::2]))
            elif kind == 'set':
                value = sorted(value)

            def encode(item):
                if isinstance(item, bytes):
                    return item.hex()
                if isinstance(item, (int, float, bool)) or item is None:
                    return item
                return [encode(part) for part in item]

            key_hash = str(db) + ':' + hashlib.sha256(key).hexdigest()
            result[key_hash] = {'type': kind, 'expires': expires,
                'sha256': hashlib.sha256(json.dumps(encode(value), separators=(',', ':')).encode()).hexdigest()}
        client.close()
    return result


APP_PROBE_AUTH = '''
import asyncio,json
from sqlalchemy import text
from app.infra.db.database import init_db,close_db,get_db
from app.infra.cache.redis_client import init_redis,close_redis,get_redis
async def main():
    await init_db()
    await init_redis()
    async for session in get_db():
        count=(await session.execute(text("SELECT count(*) FROM pg_tables WHERE schemaname='public'"))).scalar_one()
    cache=get_redis()
    if hasattr(cache, '__await__'): cache=await cache
    print('M0_PROBE='+json.dumps({'tables':count,'cachePing':await cache.ping()}))
    await close_db()
    await close_redis()
asyncio.run(main())
'''

APP_PROBE_WECHAT = '''
import json
from sqlalchemy import text
from app.db import engine
from app.agents.bus import _r
with engine.connect() as connection:
    count=connection.execute(text("SELECT count(*) FROM pg_tables WHERE schemaname='public'" )).scalar_one()
cache=_r()
print('M0_PROBE='+json.dumps({'tables':count,'cachePing':cache.ping()}))
engine.dispose()
cache.close()
'''


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--inner', nargs=3, help=argparse.SUPPRESS)
    arguments = parser.parse_args()
    if arguments.inner:
        raise SystemExit(inner(Path(arguments.inner[0]), Path(arguments.inner[1]), int(arguments.inner[2])))
    if arguments.execute:
        raise SystemExit(outer())
    parser.print_help()
