"""Additional migration gate, copied only into the disposable Capture test workspace."""
from fastapi.testclient import TestClient

from joyhouse_cloud.app import create_app
from joyhouse_cloud.cloud_router import CLOUD_CAPTURE_DESKTOP_SCOPES, CLOUD_CAPTURE_EXTENSION_SCOPES
from joyhouse_cloud.config import MarketConfig
from joyhouse_cloud.store import MarketStore
from tests.support import TEST_DATABASE_URL, clear_public_tables, require_postgres
from tests.test_capture_inbox import _capture_payload, _headers, _register


def test_capture_accounts_with_identical_device_ids_remain_isolated_and_revocable():
    require_postgres()
    config = MarketConfig(database_url=TEST_DATABASE_URL, market_id='https://cloud.example',
                          master_key=b'x' * 32, operator_token='synthetic-migration-operator-token-32',
                          dev_mode=True, web_url='https://cloud.example')
    reset = MarketStore(TEST_DATABASE_URL, market_id=config.market_id,
                        master_key=config.master_key, auto_migrate=False)
    clear_public_tables(reset._pool)
    reset.close()
    store = MarketStore(TEST_DATABASE_URL, market_id=config.market_id, master_key=config.master_key)
    try:
        with TestClient(create_app(config=config, store=store)) as client:
            users = []
            for label in ['alice', 'bob']:
                user_id, account = _register(client, f'migration-{label}@example.com')
                tokens = {}
                # Matching device and capture IDs intentionally exercise account scoping.
                for platform, scopes in [('extension', CLOUD_CAPTURE_EXTENSION_SCOPES),
                                          ('desktop', CLOUD_CAPTURE_DESKTOP_SCOPES)]:
                    device_id = f'{platform}-main'
                    store.upsert_cloud_device(user_id, device_id, device_name=device_id,
                        platform=platform, encryption_public_key=f'base64url:{label}-public-key',
                        installation_public_key=None)
                    token, _ = store.create_token(subject_type='buyer', subject_id=user_id,
                                                   actor_id=device_id, scopes=list(scopes))
                    tokens[platform] = _headers(token)
                users.append((account, tokens))
            account_a, alice = users[0]
            _, bob = users[1]
            payload_a = _capture_payload(ciphertext=b'opaque-alice')
            payload_b = _capture_payload(ciphertext=b'opaque-bob')
            path = '/api/cloud/v1/captures/changes?device_id=desktop-main&cursor=0'
            assert client.post('/api/cloud/v1/captures', headers=alice['extension'], json=payload_a).status_code == 200
            empty = client.get(path, headers=bob['desktop'])
            assert empty.status_code == 200 and empty.json()['items'] == []
            denied = client.delete('/api/cloud/v1/captures/capture-item-0001?device_id=desktop-main',
                headers={**bob['desktop'], 'Idempotency-Key': 'cross-account-delete-0001'})
            assert denied.status_code == 422
            assert denied.json()['error']['code'] == 'invalid_cloud_request'
            assert denied.json()['error']['message'] == 'capture not found'
            assert client.post('/api/cloud/v1/captures', headers=bob['extension'], json=payload_b).status_code == 200
            for headers, payload in [(alice['desktop'], payload_a), (bob['desktop'], payload_b)]:
                response = client.get(path, headers=headers)
                assert response.status_code == 200
                assert len(response.json()['items']) == 1
                assert response.json()['items'][0]['ciphertext'] == payload['ciphertext']
                assert response.json()['items'][0]['tombstone'] is False
            assert client.get(path.replace('desktop-main', 'someone-else'), headers=alice['desktop']).status_code == 403
            assert client.delete('/api/cloud/v1/devices/desktop-main', headers=account_a).status_code == 200
            assert client.get(path, headers=alice['desktop']).status_code == 401
            assert client.get(path, headers=bob['desktop']).status_code == 200
    finally:
        store.close()
