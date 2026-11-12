#!/usr/bin/env python3
"""Export installed pure-Python pytest tools for an offline isolated test runner.

Run with the reviewed legacy environment's Python. Never includes the application,
user configuration, executable entrypoints or native platform-specific modules.
"""
import argparse
import hashlib
import importlib.metadata as metadata
import json
from pathlib import Path
import tarfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    assert not args.output.exists(), 'Output must be new'
    versions, seen = {}, set()
    with tarfile.open(args.output, 'w:gz') as archive:
        for package in ['pytest', 'pluggy', 'iniconfig', 'packaging', 'pygments']:
            distribution = metadata.distribution(package)
            versions[package] = distribution.version
            root = Path(distribution.locate_file('')).resolve()
            for name in distribution.files:
                relative = Path(str(name))
                if relative.is_absolute() or '..' in relative.parts or '__pycache__' in relative.parts or relative.suffix == '.pyc':
                    continue
                absolute = Path(distribution.locate_file(name)).resolve()
                if not absolute.is_relative_to(root) or not absolute.is_file():
                    continue
                assert absolute.suffix not in ('.so', '.dylib', '.pyd', '.pth'), 'Nonportable or executable install hook'
                if str(relative) not in seen:
                    archive.add(absolute, arcname=str(relative), recursive=False)
                    seen.add(str(relative))
    print(json.dumps({'versions': versions, 'files': len(seen),
                      'sha256': hashlib.sha256(args.output.read_bytes()).hexdigest()}))


if __name__ == '__main__':
    main()
