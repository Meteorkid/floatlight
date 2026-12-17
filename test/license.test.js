import assert from 'node:assert/strict';
import test from 'node:test';

import {
    createLicenseManager,
    describeLicenseError,
    evaluateEntitlement,
    normalizeLease,
    resolveBaseUrl,
    PRODUCT_ID,
    TRIAL_DAYS,
    OFFLINE_GRACE_DAYS,
} from '../src/license.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-17T12:00:00+08:00');

function memoryStorage() {
    const map = new Map();
    return {
        getItem: (key) => map.get(key) ?? null,
        setItem: (key, value) => map.set(key, String(value)),
        dump: () => [...map.values()].join('\n'),
    };
}

function jsonResponse(body, status = 200) {
    return { ok: status >= 200 && status < 300, status, json: async () => body };
}

test('evaluateEntitlement: trial / paid / grace / expired / unknown', () => {
    assert.equal(evaluateEntitlement({}, NOW).status, 'unknown');
    assert.equal(evaluateEntitlement({}, NOW).entitled, true);

    const trial = evaluateEntitlement(
        { trial: { expiresAt: NOW + 3 * DAY, source: 'server' } },
        NOW,
    );
    assert.deepEqual(
        { status: trial.status, entitled: trial.entitled, remainingDays: trial.remainingDays },
        { status: 'trial', entitled: true, remainingDays: 3 },
    );

    const paidPerpetual = evaluateEntitlement(
        { paid: { expiresAt: null, lastVerifiedAt: NOW } },
        NOW + 365 * DAY,
    );
    assert.equal(paidPerpetual.status, 'paid');
    assert.equal(paidPerpetual.entitled, true);

    const grace = evaluateEntitlement(
        { paid: { expiresAt: NOW - DAY, lastVerifiedAt: NOW - 2 * DAY } },
        NOW,
    );
    assert.equal(grace.status, 'offline-grace');
    assert.equal(grace.entitled, true);

    const expired = evaluateEntitlement(
        {
            trial: { expiresAt: NOW - DAY, source: 'server' },
            paid: { expiresAt: NOW - (OFFLINE_GRACE_DAYS + 1) * DAY, lastVerifiedAt: NOW },
        },
        NOW,
    );
    assert.equal(expired.status, 'expired');
    assert.equal(expired.entitled, false);
});

test('normalizeLease: lease + deviceToken, trial default 7 days, seconds timestamp', () => {
    const trial = normalizeLease({ lease: { kind: 'trial' }, deviceToken: 'tok-1' }, 'trial', NOW);
    assert.equal(trial.kind, 'trial');
    assert.equal(trial.expiresAt, NOW + TRIAL_DAYS * DAY);
    assert.equal(trial.deviceToken, 'tok-1');

    const paid = normalizeLease(
        { lease: { type: 'paid', expiresAt: Math.floor(NOW / 1000) }, deviceToken: 'tok-2' },
        'paid',
        NOW,
    );
    assert.equal(paid.kind, 'paid');
    assert.equal(paid.expiresAt, NOW - (NOW % 1000));
});

test('resolveBaseUrl: configurable, invalid falls back to default', () => {
    assert.equal(resolveBaseUrl('https://example.com/'), 'https://example.com');
    assert.equal(resolveBaseUrl('javascript:alert(1)'), 'https://www.imagentx.top');
    assert.equal(resolveBaseUrl(''), 'https://www.imagentx.top');
    assert.equal(resolveBaseUrl(undefined), 'https://www.imagentx.top');
});

test('describeLicenseError: Chinese messages incl. 3-device limit', () => {
    assert.match(describeLicenseError('device_limit_reached', 409), /3 台/);
    assert.match(describeLicenseError('invalid_code', 400), /激活码无效/);
    assert.match(describeLicenseError('trial_expired', 403), /试用已结束/);
    assert.match(describeLicenseError('whatever', 500), /暂时不可用/);
});

test('init: first launch starts 7-day trial via API with productId webgl-fluid-sim', async () => {
    const calls = [];
    const manager = createLicenseManager({
        storage: memoryStorage(),
        now: () => NOW,
        fetchImpl: async (url, init) => {
            calls.push({ url, body: JSON.parse(init.body) });
            return jsonResponse({
                ok: true,
                lease: { kind: 'trial', expiresAt: new Date(NOW + TRIAL_DAYS * DAY).toISOString() },
                deviceToken: 'trial-token',
            });
        },
    });

    const snap = await manager.init();
    assert.equal(snap.status, 'trial');
    assert.equal(snap.remainingDays, TRIAL_DAYS);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://www.imagentx.top/api/software-licenses/trial');
    assert.equal(calls[0].body.productId, PRODUCT_ID);
    assert.equal(calls[0].body.productId, 'webgl-fluid-sim');
    assert.ok(calls[0].body.deviceId);
    assert.ok(calls[0].body.deviceName);
});

test('init: offline first launch grants local trial, keeps data entry open', async () => {
    const manager = createLicenseManager({
        storage: memoryStorage(),
        now: () => NOW,
        fetchImpl: async () => { throw new Error('offline'); },
    });
    const snap = await manager.init();
    assert.equal(snap.status, 'trial');
    assert.equal(snap.trialSource, 'local');
    assert.equal(snap.entitled, true);
});

test('init: expired server trial is not re-requested (no trial reset)', async () => {
    const storage = memoryStorage();
    storage.setItem('floatlight.license.v1', JSON.stringify({
        deviceId: 'dev-1',
        deviceToken: null,
        trial: { expiresAt: NOW - DAY, source: 'server' },
        paid: null,
    }));
    let calls = 0;
    const manager = createLicenseManager({
        storage,
        now: () => NOW,
        fetchImpl: async () => { calls += 1; return jsonResponse({ ok: true }); },
    });
    const snap = await manager.init();
    assert.equal(snap.status, 'expired');
    assert.equal(snap.entitled, false);
    assert.equal(calls, 0);
});

test('activate + deactivate: code not stored, unbind falls back to trial', async () => {
    const storage = memoryStorage();
    const actions = [];
    const manager = createLicenseManager({
        storage,
        now: () => NOW,
        fetchImpl: async (url, init) => {
            const action = url.split('/').pop();
            actions.push({ action, body: JSON.parse(init.body) });
            if (action === 'trial') {
                return jsonResponse({
                    lease: { kind: 'trial', expiresAt: NOW + TRIAL_DAYS * DAY },
                    deviceToken: 'trial-token',
                });
            }
            if (action === 'activate') {
                return jsonResponse({
                    lease: { kind: 'paid', expiresAt: null },
                    deviceToken: 'paid-token',
                });
            }
            return jsonResponse({ ok: true });
        },
    });

    await manager.init();
    const paid = await manager.activate('  ABCD-1234  ');
    assert.equal(paid.status, 'paid');
    assert.equal(actions[1].body.code, 'ABCD-1234');
    assert.ok(!storage.dump().includes('ABCD-1234'), 'activation code must not be stored');

    const afterUnbind = await manager.deactivate();
    assert.equal(actions[2].action, 'deactivate');
    assert.equal(actions[2].body.deviceToken, 'paid-token');
    assert.equal(afterUnbind.status, 'trial');
    assert.equal(afterUnbind.hasDeviceToken, false);
});

test('activate: device limit and empty code give Chinese errors', async () => {
    const manager = createLicenseManager({
        storage: memoryStorage(),
        now: () => NOW,
        fetchImpl: async () => jsonResponse(
            { ok: false, error: { code: 'device_limit_reached' } },
            409,
        ),
    });
    await assert.rejects(() => manager.activate('X'), /已绑满 3 台/);
    await assert.rejects(() => manager.activate('   '), /请先输入激活码/);
});

test('refresh: network failure keeps paid lease within offline grace', async () => {
    const storage = memoryStorage();
    storage.setItem('floatlight.license.v1', JSON.stringify({
        deviceId: 'dev-1',
        deviceToken: 'paid-token',
        trial: null,
        paid: { expiresAt: NOW - DAY, lastVerifiedAt: NOW - 2 * DAY },
    }));
    const manager = createLicenseManager({
        storage,
        now: () => NOW,
        fetchImpl: async () => { throw new Error('offline'); },
    });
    const snap = await manager.init();
    assert.equal(snap.status, 'offline-grace');
    assert.equal(snap.entitled, true);
});

test('deactivate: offline failure keeps binding (no fake unbind)', async () => {
    const storage = memoryStorage();
    storage.setItem('floatlight.license.v1', JSON.stringify({
        deviceId: 'dev-1',
        deviceToken: 'paid-token',
        trial: null,
        paid: { expiresAt: null, lastVerifiedAt: NOW },
    }));
    const manager = createLicenseManager({
        storage,
        now: () => NOW,
        fetchImpl: async () => { throw new Error('offline'); },
    });
    await assert.rejects(() => manager.deactivate(), /连不上授权服务/);
    assert.equal(manager.snapshot().status, 'paid');
    assert.equal(manager.snapshot().hasDeviceToken, true);
});

test('base URL is configurable per deployment', async () => {
    const urls = [];
    const manager = createLicenseManager({
        storage: memoryStorage(),
        baseUrl: 'https://license.example.test/',
        now: () => NOW,
        fetchImpl: async (url) => {
            urls.push(url);
            return jsonResponse({ lease: { kind: 'trial' }, deviceToken: 't' });
        },
    });
    await manager.init();
    assert.equal(urls[0], 'https://license.example.test/api/software-licenses/trial');
});
