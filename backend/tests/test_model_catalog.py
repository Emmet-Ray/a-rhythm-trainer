"""各供应商的字段映射，及所有目录共用的解析和缓存约定。"""


import httpx2 as httpx
import pytest

from assistant.models import ModelConnectionError
from assistant.models.errors import AuthorizationRequired
from assistant.models.providers import PROVIDERS, deepseek
from assistant.models.providers.catalog import catalog_model, load_catalog


@pytest.mark.parametrize('provider,url,payload,expected', [
    ('deepseek', 'https://api.deepseek.com/models', {'data': [{'id': 'deep-test'}]},
     [{'id': 'deep-test', 'name': 'deep-test', 'supports_images': None}]),
    ('zhipu', 'https://open.bigmodel.cn/api/paas/v4/models', {'data': [
        {'id': 'glm-5.3'}, {'id': 'glm-5.3-flash'}, {'id': 'glm-5.4'}, {'id': 'glm-new'},
        {'id': 'glm-5.10'},
        # 若供应商更新了已知型号的能力，远端声明优先。
        {'id': 'glm-5.2', 'input_modalities': ['text', 'image']},
    ]}, [
        {'id': 'glm-5.3', 'name': 'glm-5.3', 'supports_images': False},
        {'id': 'glm-5.3-flash', 'name': 'glm-5.3-flash', 'supports_images': True},
        {'id': 'glm-5.4', 'name': 'glm-5.4', 'supports_images': True},
        {'id': 'glm-new', 'name': 'glm-new', 'supports_images': None},
        {'id': 'glm-5.10', 'name': 'glm-5.10', 'supports_images': None},
        {'id': 'glm-5.2', 'name': 'glm-5.2', 'supports_images': True},
    ]),
])
def test_provider_catalogs_expose_the_same_public_contract(monkeypatch, provider, url, payload, expected):
    def get(actual_url, **kwargs):
        assert actual_url == url
        assert kwargs['headers']['Authorization'] == 'Bearer test-only-secret'
        return httpx.Response(200, json=payload, request=httpx.Request('GET', url))
    monkeypatch.setattr(httpx, 'get', get)
    assert PROVIDERS[provider].list_models('test-only-secret') == expected


@pytest.mark.parametrize('failure', ['401', '503', 'malformed', 'empty', 'network'])
def test_catalog_failures_are_sanitized(monkeypatch, failure):
    def get(url, **kwargs):
        if failure == 'network':
            raise httpx.ConnectError('test-only-secret')
        payload = {'data': []} if failure == 'empty' else {'error': 'test-only-secret'}
        status = int(failure) if failure.isdigit() else 200
        return httpx.Response(status, json=payload, request=httpx.Request('GET', url))

    monkeypatch.setattr(httpx, 'get', get)
    with pytest.raises(ModelConnectionError) as caught:
        load_catalog(deepseek, 'test-only-secret')
    assert 'test-only-secret' not in str(caught.value)
    assert isinstance(caught.value, AuthorizationRequired) == (failure == '401')


@pytest.mark.parametrize('modalities,expected', [
    (['text', 'image'], True), (['text'], False), (None, None), ([], None), ('image', None),
])
def test_catalog_distinguishes_unsupported_images_from_unknown(modalities, expected):
    assert catalog_model('new-model', 'New', modalities)['supports_images'] is expected
