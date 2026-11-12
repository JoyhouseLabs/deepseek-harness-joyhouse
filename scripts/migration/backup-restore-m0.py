#!/usr/bin/env python3
"""Explicitly invoked on the production host; creates backups and isolated restore DBs.

No service stop/restart, production write, traffic switch or credential output.
Online snapshots are per database, NOT one atomic cross-service recovery point.
Backup paths contain private data. Keep them on the host, mode 0700.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
import tarfile
import time
import uuid


def run(args, **kwargs):
    return subprocess.run(args, check=True, stderr=subprocess.PIPE, **kwargs)


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def pg(db, sql):
    return run(['runuser', '-u', 'postgres', '--', 'psql', '-X', '-At',
                '-v', 'ON_ERROR_STOP=1', db, '-c', sql], stdout=subprocess.PIPE).stdout.decode().strip()


def pg_counts(db):
    tables = pg(db, "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename").splitlines()
    return {t: int(pg(db, 'SELECT count(*) FROM "' + t.replace('"', '""') + '"')) for t in tables}


def sqlite_check(path):
    with sqlite3.connect(path.as_uri() + '?mode=ro', uri=True) as db:
        checks = [r[0] for r in db.execute('PRAGMA integrity_check')]
        assert checks == ['ok'], 'SQLite integrity check failed'
        assert db.execute('PRAGMA foreign_key_check').fetchone() is None, 'SQLite foreign key failure'
        tables = [r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
        return {t: db.execute('SELECT count(*) FROM "' + t.replace('"', '""') + '"').fetchone()[0] for t in tables}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute', action='store_true', help='Create protected server backups and ephemeral restore databases')
    args = parser.parse_args()
    if not args.execute:
        parser.print_help()
        return
    assert os.geteuid() == 0, 'Run on the reviewed production host as root'
    os.umask(0o077)
    started = time.monotonic()
    stamp = time.strftime('%Y%m%dT%H%M%SZ', time.gmtime()) + '-' + uuid.uuid4().hex[:8]
    root = Path('/var/backups/joyhouse-migration') / ('m0-' + stamp)
    root.mkdir(parents=True, mode=0o700)
    report = {'directory': str(root), 'snapshot': 'online-per-database-not-cross-service-atomic',
              'postgres': {}, 'sqlite': [], 'files': {}, 'archives': {}}
    try:
        for label, source in [('workspaces', '/var/lib/lifeos-web/workspaces'),
                              ('library', '/var/lib/joyhouse-library-sync'),
                              ('fitness-assets', '/opt/lifeos-web/content/fitness')]:
            src = Path(source)
            if not src.exists():
                report['files'][label] = {'present': False}
                continue
            count = size = 0
            for file in sorted(src.rglob('*')):
                assert not file.is_symlink(), 'Unexpected data symlink; manual review required'
                if not file.is_file() or file.name.endswith(('-wal', '-shm', '-journal')):
                    continue
                relative = file.relative_to(src)
                dest = root / 'snapshot' / label / relative
                dest.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                if file.suffix in ('.db', '.sqlite', '.sqlite3'):
                    source_db = sqlite3.connect(file.as_uri() + '?mode=ro', uri=True, timeout=10)
                    target_db = sqlite3.connect(dest)
                    try:
                        deadline = time.monotonic() + 120
                        def progress(status, remaining, total):
                            if time.monotonic() > deadline:
                                raise TimeoutError('SQLite online backup timed out')
                        source_db.backup(target_db, pages=256, progress=progress)
                    finally:
                        target_db.close()
                        source_db.close()
                    counts = sqlite_check(dest)
                    restored = root / 'restore' / label / relative
                    restored.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                    shutil.copy2(dest, restored)
                    assert digest(dest) == digest(restored)
                    assert sqlite_check(restored) == counts
                    report['sqlite'].append({'system': label, 'tables': counts,
                                             'sha256': digest(dest), 'integrity': 'ok', 'foreign_keys': 'ok', 'restore': 'passed'})
                else:
                    before = digest(file)
                    shutil.copy2(file, dest)
                    assert before == digest(dest) == digest(file), 'File changed during snapshot; retry required'
                    restored = root / 'restore' / label / relative
                    restored.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
                    shutil.copy2(dest, restored)
                    assert digest(restored) == before
                count += 1
                size += dest.stat().st_size
            report['files'][label] = {'present': True, 'files': count, 'bytes': size, 'copy_hashes': 'passed'}
        for db in ['lifeos_web_prod', 'joyhouse_cloud_capture']:
            target = 'joyhouse_m0_' + uuid.uuid4().hex[:16]
            dump = root / (db + '.dump')
            before = pg_counts(db)
            with dump.open('xb') as stream:
                run(['runuser', '-u', 'postgres', '--', 'pg_dump', '-Fc', db], stdout=stream)
            with dump.open('rb') as stream:
                run(['runuser', '-u', 'postgres', '--', 'pg_restore', '--list'], stdin=stream, stdout=subprocess.DEVNULL)
            after = pg_counts(db)
            run(['runuser', '-u', 'postgres', '--', 'createdb', target], stdout=subprocess.DEVNULL)
            try:
                with dump.open('rb') as stream:
                    run(['runuser', '-u', 'postgres', '--', 'pg_restore', '--exit-on-error',
                         '--no-owner', '--no-privileges', '-d', target], stdin=stream, stdout=subprocess.DEVNULL)
                restored = pg_counts(target)
                constraints = int(pg(target, "SELECT count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated"))
                assert constraints == 0, 'Unvalidated restored constraints'
                report['postgres'][db] = {'sha256': digest(dump), 'bytes': dump.stat().st_size,
                    'tables': restored, 'restore': 'passed', 'unvalidated_constraints': constraints,
                    'source_counts_stable_and_match': before == after == restored}
            finally:
                # Only the random database successfully created by this invocation.
                run(['runuser', '-u', 'postgres', '--', 'dropdb', target], stdout=subprocess.DEVNULL)
        # Retain deployed source and protected configuration for operator recovery.
        groups = {
            'deployment': ['/opt/lifeos-web/current', '/opt/joyhouse-library-sync/current',
                           '/opt/joyhouse-cloud/staging/current'],
            'configuration': ['/etc/lifeos-web', '/etc/joyhouse-cloud-capture.env',
                              '/etc/systemd/system/lifeos-web.service', '/etc/systemd/system/joyhouse-library-sync.service',
                              '/etc/systemd/system/joyhouse-cloud-capture.service',
                              '/etc/nginx/conf.d/app.joyhouse.chat.conf', '/etc/nginx/conf.d/cloud.joyhouse.chat.conf']}
        for label, paths in groups.items():
            archive = root / (label + '.tar.gz')
            def accept(info):
                if any(p in ('node_modules', '.venv', '.git', '__pycache__') for p in Path(info.name).parts):
                    return None
                return info
            with tarfile.open(archive, 'w:gz') as tar:
                for path in paths:
                    source = Path(path).resolve()
                    assert source.exists(), 'Missing required recovery source'
                    tar.add(source, arcname=path.lstrip('/'), filter=accept)
            with tarfile.open(archive) as tar:
                members = len(tar.getmembers())
            report['archives'][label] = {'sha256': digest(archive), 'bytes': archive.stat().st_size, 'members': members}
        report['status'] = 'database-and-file-restore-passed-service-boot-not-tested'
    except Exception as error:
        # Do not print command output, database values or secrets on failure.
        report['status'] = 'incomplete'
        report['error_type'] = type(error).__name__
        raise
    finally:
        report['seconds'] = round(time.monotonic() - started, 2)
        (root / 'report.json').write_text(json.dumps(report, indent=2) + '\n')
        print(json.dumps(report))


if __name__ == '__main__':
    main()
