#!/usr/bin/env python3
"""Back up shared identity/WeChat databases; restore only into newly created scratch DBs.

No shared production schema, credentials, Redis state or service configuration is changed.
Backups are private, host-local recovery material; only aggregate results are printed.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tarfile
import time
import uuid


def run(args, **kwargs):
    return subprocess.run(args, check=True, stderr=subprocess.PIPE, **kwargs)


def query(db, sql):
    return run(['runuser', '-u', 'postgres', '--', 'psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', db, '-c', sql], stdout=subprocess.PIPE).stdout.decode().strip()


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--execute', action='store_true')
    args = parser.parse_args()
    if not args.execute:
        parser.print_help()
        return
    assert os.geteuid() == 0
    os.umask(0o077)
    root = Path('/var/backups/joyhouse-migration') / ('m0-shared-' + time.strftime('%Y%m%dT%H%M%SZ', time.gmtime()) + '-' + uuid.uuid4().hex[:8])
    root.mkdir(parents=True, mode=0o700)
    report = {'directory': str(root), 'scope': 'shared-database-restore-only; no identity/WeChat service boot or Redis recovery', 'databases': {}}
    start = time.monotonic()
    try:
        for source in ['joyhouse', 'smartstudy']:
            dump = root / (source + '.dump')
            before = query(source, "SELECT count(*) FROM pg_tables WHERE schemaname='public'")
            with dump.open('xb') as stream:
                run(['runuser', '-u', 'postgres', '--', 'pg_dump', '-Fc', source], stdout=stream)
            target = 'joyhouse_m0_' + uuid.uuid4().hex[:16]
            run(['runuser', '-u', 'postgres', '--', 'createdb', target], stdout=subprocess.DEVNULL)
            try:
                with dump.open('rb') as stream:
                    run(['runuser', '-u', 'postgres', '--', 'pg_restore', '--exit-on-error', '--no-owner', '--no-privileges', '-d', target], stdin=stream, stdout=subprocess.DEVNULL)
                restored = query(target, "SELECT count(*) FROM pg_tables WHERE schemaname='public'")
                assert before == restored, 'Schema changed during backup'
                invalid = int(query(target, "SELECT count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated"))
                existing_invalid = int(query(source, "SELECT count(*) FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated"))
                assert invalid == existing_invalid, 'Constraint validation differs from source'
                report['databases'][source] = {'sha256': digest(dump), 'bytes': dump.stat().st_size,
                    'public_tables': int(restored), 'unvalidated_constraints': invalid,
                    'restore': 'passed', 'row_level_comparison': 'not-performed'}
            finally:
                run(['runuser', '-u', 'postgres', '--', 'dropdb', target], stdout=subprocess.DEVNULL)
        paths = ['/deploy/joyhouselabs/backend/.env', '/opt/smart-study/apps/api/.env', '/etc/joyhouse-cloud.env',
                 '/etc/systemd/system/joyhouselabs-backend.service', '/etc/systemd/system/smart-study-api.service',
                 '/etc/systemd/system/joyhouse-cloud.service', '/etc/nginx/conf.d/auth.joyhouse.chat.conf']
        archive = root / 'protected-configuration.tar.gz'
        with tarfile.open(archive, 'w:gz') as tar:
            for name in paths:
                path = Path(name)
                assert path.is_file(), 'Missing dependency configuration'
                tar.add(path, arcname=name.lstrip('/'), recursive=False)
        report['configuration'] = {'files': len(paths), 'sha256': digest(archive), 'bytes': archive.stat().st_size}
        report['status'] = 'passed-with-stated-scope'
    finally:
        report['seconds'] = round(time.monotonic() - start, 2)
        (root / 'report.json').write_text(json.dumps(report, indent=2) + '\n')
        print(json.dumps(report))


if __name__ == '__main__':
    main()
