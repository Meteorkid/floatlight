// Floatlight 官方托管版授权（7 天试用 + 激活码）。
//
// 许可证定位（AGPL-3.0-only）：激活只对应官方托管构建 / 托管服务与支持权益，
// 不限制 AGPL 授予的权利。任何人都可以依法取得源码、fork、修改、自行部署，
// 也可以在自己的版本里去掉这套激活门；分发或通过网络提供修改版时，须按
// AGPL-3.0 提供对应源码并以同一许可证授权。本文件不包含任何密钥，激活码
// 只在用户输入时发送给授权服务校验，本地不保存激活码原文。

export const PRODUCT_ID = 'webgl-fluid-sim';
export const DEFAULT_LICENSE_API_BASE_URL = 'https://www.imagentx.top';
export const TRIAL_DAYS = 7;
export const MAX_DEVICES = 3;
export const OFFLINE_GRACE_DAYS = 3;

const DAY_MS = 24 * 60 * 60 * 1000;
const STORAGE_KEY = 'floatlight.license.v1';
const REQUEST_TIMEOUT_MS = 8000;

export class LicenseError extends Error {
    constructor(message, code = 'unknown') {
        super(message);
        this.name = 'LicenseError';
        this.code = code;
    }
}

/** 解析授权服务 base URL：显式配置 > 页面全局变量 > 默认值；只接受 http(s)。 */
export function resolveBaseUrl(explicit) {
    const candidates = [
        explicit,
        typeof globalThis !== 'undefined'
            ? globalThis.FLOATLIGHT_LICENSE_API_BASE_URL
            : undefined,
    ];
    for (const candidate of candidates) {
        if (typeof candidate !== 'string' || !candidate.trim()) continue;
        try {
            const url = new URL(candidate.trim());
            if (url.protocol === 'https:' || url.protocol === 'http:') {
                return url.href.replace(/\/+$/, '');
            }
        } catch {
            // 配置无效时回退默认值，不让坏配置把授权入口打死。
        }
    }
    return DEFAULT_LICENSE_API_BASE_URL;
}

function parseTime(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number' && Number.isFinite(value)) {
        // 秒级时间戳补成毫秒。
        return value < 1e12 ? value * 1000 : value;
    }
    const parsed = Date.parse(String(value));
    return Number.isNaN(parsed) ? null : parsed;
}

function firstDefined(...values) {
    return values.find((value) => value !== undefined && value !== null && value !== '');
}

/**
 * 把服务端返回归一化为 { kind, expiresAt, deviceToken }。
 * 契约：POST /api/software-licenses/{trial,activate,refresh,deactivate}
 * 返回 lease + deviceToken；字段命名做兼容读取，避免服务端小改就全挂。
 */
export function normalizeLease(payload, fallbackKind = 'paid', now = Date.now()) {
    const root = payload && typeof payload === 'object' ? payload : {};
    const lease = firstDefined(root.lease, root.data?.lease, root.data, root);
    const leaseObject = lease && typeof lease === 'object' ? lease : {};

    const kindHint = String(
        firstDefined(leaseObject.kind, leaseObject.type, leaseObject.plan, leaseObject.status, ''),
    ).toLowerCase();
    const kind = kindHint.includes('trial') ? 'trial' : fallbackKind;

    let expiresAt = parseTime(firstDefined(
        leaseObject.expiresAt,
        leaseObject.expires_at,
        leaseObject.trialEndsAt,
        leaseObject.trial_ends_at,
        leaseObject.validUntil,
        leaseObject.valid_until,
        leaseObject.endsAt,
        leaseObject.ends_at,
        root.expiresAt,
    ));
    if (expiresAt === null && kind === 'trial') {
        expiresAt = now + TRIAL_DAYS * DAY_MS;
    }

    const deviceToken = firstDefined(
        root.deviceToken,
        root.device_token,
        leaseObject.deviceToken,
        leaseObject.device_token,
        root.data?.deviceToken,
    );

    return {
        kind,
        expiresAt,
        deviceToken: typeof deviceToken === 'string' ? deviceToken : null,
    };
}

/** 把服务端错误码 / HTTP 状态映射成中文提示。 */
export function describeLicenseError(code, httpStatus) {
    const normalized = String(code || '').toLowerCase();
    if (/device.*(limit|max)|too_many|limit.*device|max_devices/.test(normalized)) {
        return `这枚激活码已绑满 ${MAX_DEVICES} 台设备。请先在不用的设备上解绑，再回来激活。`;
    }
    if (/invalid.*code|code.*(invalid|not_found)|not_found.*code|unknown_code/.test(normalized)) {
        return '激活码无效，请核对后重新输入（注意不要多复制空格）。';
    }
    if (/revoked|disabled|banned/.test(normalized)) {
        return '这枚激活码已被停用，如有疑问请联系支持。';
    }
    if (/trial.*(expired|used|ended)/.test(normalized)) {
        return '7 天试用已结束。输入激活码即可继续使用官方托管版附加功能。';
    }
    if (/expired/.test(normalized)) {
        return '授权已过期，请输入新的激活码。';
    }
    if (/device_not_found|invalid_token|token.*(invalid|expired)|unauthorized/.test(normalized)) {
        return '本机授权已失效（可能已在其他地方解绑），请重新输入激活码。';
    }
    if (/product.*not_found|unknown_product/.test(normalized) || httpStatus === 404) {
        return '授权服务尚未开通该产品，请稍后再试。';
    }
    if (httpStatus === 429 || /rate|too_many_requests/.test(normalized)) {
        return '尝试太频繁，请稍等一会儿再试。';
    }
    if (httpStatus >= 500) {
        return '授权服务暂时不可用，请稍后再试。你的数据和设置都保留着。';
    }
    if (httpStatus >= 400) {
        return '授权请求未通过，请核对激活码后重试。';
    }
    return '授权校验失败，请检查网络后重试。';
}

/**
 * 纯函数判定当前权益。
 * state: { trial: {expiresAt, source} | null,
 *          paid: {expiresAt: number|null, lastVerifiedAt} | null }
 * 核心流体模拟永远可用；entitled 只决定官方托管版附加功能是否解锁。
 */
export function evaluateEntitlement(state, now = Date.now()) {
    const paid = state?.paid ?? null;
    const trial = state?.trial ?? null;

    if (paid) {
        if (paid.expiresAt === null || paid.expiresAt === undefined || now <= paid.expiresAt) {
            return {
                status: 'paid',
                entitled: true,
                expiresAt: paid.expiresAt ?? null,
                remainingDays: paid.expiresAt
                    ? Math.max(0, Math.ceil((paid.expiresAt - now) / DAY_MS))
                    : null,
            };
        }
        if (now <= paid.expiresAt + OFFLINE_GRACE_DAYS * DAY_MS) {
            return {
                status: 'offline-grace',
                entitled: true,
                expiresAt: paid.expiresAt,
                remainingDays: 0,
            };
        }
    }

    if (trial && typeof trial.expiresAt === 'number' && now <= trial.expiresAt) {
        return {
            status: 'trial',
            entitled: true,
            expiresAt: trial.expiresAt,
            remainingDays: Math.max(0, Math.ceil((trial.expiresAt - now) / DAY_MS)),
        };
    }

    if (paid || trial) {
        return {
            status: 'expired',
            entitled: false,
            expiresAt: trial?.expiresAt ?? paid?.expiresAt ?? null,
            remainingDays: 0,
        };
    }

    // 尚未初始化：先不锁，避免首屏闪锁；init() 完成后会给出确定状态。
    return { status: 'unknown', entitled: true, expiresAt: null, remainingDays: null };
}

function defaultStorage() {
    try {
        return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
        return null;
    }
}

function newDeviceId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `floatlight-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function createLicenseManager(options = {}) {
    const storage = options.storage ?? defaultStorage();
    const fetchImpl = options.fetchImpl
        ?? (typeof fetch !== 'undefined' ? fetch.bind(globalThis) : null);
    const baseUrl = resolveBaseUrl(options.baseUrl);
    const productId = options.productId ?? PRODUCT_ID;
    const deviceName = String(options.deviceName ?? 'Floatlight Web').slice(0, 64);
    const now = options.now ?? (() => Date.now());
    const onChange = options.onChange ?? (() => {});

    let memoryState = null;

    function load() {
        if (memoryState) return memoryState;
        let parsed = null;
        try {
            const raw = storage?.getItem(STORAGE_KEY);
            parsed = raw ? JSON.parse(raw) : null;
        } catch {
            parsed = null;
        }
        memoryState = {
            deviceId: typeof parsed?.deviceId === 'string' && parsed.deviceId
                ? parsed.deviceId
                : newDeviceId(),
            deviceToken: typeof parsed?.deviceToken === 'string' ? parsed.deviceToken : null,
            trial: parsed?.trial && typeof parsed.trial.expiresAt === 'number'
                ? { expiresAt: parsed.trial.expiresAt, source: parsed.trial.source ?? 'server' }
                : null,
            paid: parsed?.paid
                ? {
                    expiresAt: typeof parsed.paid.expiresAt === 'number'
                        ? parsed.paid.expiresAt
                        : null,
                    lastVerifiedAt: parsed.paid.lastVerifiedAt ?? null,
                }
                : null,
        };
        return memoryState;
    }

    function save() {
        const state = load();
        try {
            storage?.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch {
            // 隐私模式等不可写场景：仅保留内存状态，不报错打扰用户。
        }
        onChange(snapshot());
    }

    function snapshot() {
        const state = load();
        return {
            ...evaluateEntitlement(state, now()),
            hasDeviceToken: Boolean(state.deviceToken),
            trialSource: state.trial?.source ?? null,
        };
    }

    async function request(action, extraBody = {}) {
        if (!fetchImpl) {
            throw new LicenseError('当前环境不支持联网校验，请检查网络后重试。', 'no_fetch');
        }
        const state = load();
        const controller = typeof AbortController !== 'undefined'
            ? new AbortController()
            : null;
        const timer = controller
            ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
            : null;
        let response;
        try {
            response = await fetchImpl(`${baseUrl}/api/software-licenses/${action}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    productId,
                    deviceId: state.deviceId,
                    deviceName,
                    ...extraBody,
                }),
                signal: controller?.signal,
            });
        } catch {
            throw new LicenseError(
                '连不上授权服务，请检查网络后重试。你的数据和设置都保留着。',
                'network',
            );
        } finally {
            if (timer) clearTimeout(timer);
        }

        let payload = null;
        try {
            payload = await response.json();
        } catch {
            payload = null;
        }
        if (!response.ok || payload?.ok === false) {
            const code = firstDefined(
                payload?.error?.code,
                payload?.code,
                payload?.error,
                `http_${response.status}`,
            );
            throw new LicenseError(
                describeLicenseError(code, response.status),
                String(code),
            );
        }
        return payload ?? {};
    }

    function applyLease(payload, fallbackKind) {
        const state = load();
        const lease = normalizeLease(payload, fallbackKind, now());
        if (lease.deviceToken) state.deviceToken = lease.deviceToken;
        if (lease.kind === 'trial') {
            state.trial = { expiresAt: lease.expiresAt, source: 'server' };
        } else {
            state.paid = { expiresAt: lease.expiresAt, lastVerifiedAt: now() };
        }
        save();
        return snapshot();
    }

    async function startTrial() {
        const payload = await request('trial');
        return applyLease(payload, 'trial');
    }

    /** 启动时调用：已激活则刷新租约；无试用记录则开通 7 天试用。 */
    async function init() {
        const state = load();
        save(); // 先把 deviceId 落盘，保证同一浏览器试用/激活用同一设备标识。

        if (state.paid && state.deviceToken) {
            try {
                const payload = await request('refresh', {
                    deviceToken: state.deviceToken,
                });
                return applyLease(payload, 'paid');
            } catch (error) {
                if (/revoked|disabled|device_not_found|invalid_token/.test(error.code)) {
                    state.paid = null;
                    state.deviceToken = null;
                    save();
                }
                // 网络失败等：保留本地租约，靠离线宽限判定，不误锁。
                return snapshot();
            }
        }

        const trial = state.trial;
        const trialActive = trial && now() <= trial.expiresAt;
        if (trialActive && trial.source === 'server') {
            return snapshot();
        }
        if (trial && !trialActive && trial.source === 'server') {
            // 服务端试用已到期：不重复申请，避免把试用刷重置。
            return snapshot();
        }

        try {
            return await startTrial();
        } catch {
            if (!trial) {
                // 首次启动且连不上服务：先给本地 7 天试用，下次联网再以服务端为准锚定。
                state.trial = {
                    expiresAt: now() + TRIAL_DAYS * DAY_MS,
                    source: 'local',
                };
                save();
            }
            return snapshot();
        }
    }

    async function activate(code) {
        const trimmed = String(code ?? '').trim();
        if (!trimmed) {
            throw new LicenseError('请先输入激活码。', 'empty_code');
        }
        const payload = await request('activate', { code: trimmed });
        return applyLease(payload, 'paid');
    }

    async function deactivate() {
        const state = load();
        if (!state.deviceToken) {
            throw new LicenseError('本机没有可解绑的激活记录。', 'no_device_token');
        }
        try {
            await request('deactivate', { deviceToken: state.deviceToken });
        } catch (error) {
            // 服务端已无此设备记录时，本地清理即可视为解绑完成。
            if (!/device_not_found|invalid_token/.test(error.code)) throw error;
        }
        state.paid = null;
        state.deviceToken = null;
        save();
        return snapshot();
    }

    return {
        init,
        activate,
        deactivate,
        snapshot,
        isEntitled: () => snapshot().entitled,
        baseUrl,
        productId,
    };
}
