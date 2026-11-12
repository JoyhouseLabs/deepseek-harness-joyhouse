#!/usr/bin/env python3
"""Read-only, unauthenticated probes; never starts OAuth or follows redirects."""
import json
import time
import urllib.error
import urllib.request


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


CASES = [
    ('https://app.joyhouse.chat/api/health', 200, {'status': 'ok', 'application': 'joyhouse-lifeos'}),
    ('https://cloud.joyhouse.chat/healthz', 200, {'ok': True, 'protocol': 1}),
    ('https://app.joyhouse.chat/api/lifeos/devices', 401, {}),
    ('https://app.joyhouse.chat/api/lifeos/device/status', 401, {}),
    ('https://app.joyhouse.chat/api/cloud/v1/devices', 401, {}),
    ('https://cloud.joyhouse.chat/web/api/session', 401, {}),
    ('https://cloud.joyhouse.chat/v1/vaults/m0-synthetic-vault/manifest', 401, {}),
]


def main():
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    checks = []
    for url, expected, fields in CASES:
        start = time.monotonic()
        try:
            response = opener.open(url, timeout=15)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            body = json.load(response)
            passed = response.code == expected and all(body.get(k) == v for k, v in fields.items())
            checks.append({'url': url, 'status': response.code, 'expected': expected, 'passed': passed,
                           'json_keys': sorted(body), 'milliseconds': round((time.monotonic() - start) * 1000)})
    print(json.dumps({'checks': checks, 'passed': all(x['passed'] for x in checks)}))
    if not all(x['passed'] for x in checks):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
