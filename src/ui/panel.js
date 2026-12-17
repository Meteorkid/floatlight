import { DYE_QUALITY, SIM_RESOLUTIONS } from '../config.js';

export function createPanel({
    config,
    i18n,
    solver,
    gestureState,
    onQualityChange,
    onScreenshot,
    onBackgroundMode,
    onBackgroundColor,
    onGestureToggle,
    license,
    onLicenseMessage,
}) {
    const root = document.getElementById('ui-root');
    const openButton = document.getElementById('panel-open');
    let visible = true;
    let gestureCheckbox = null;
    let gestureStatusElement = null;
    let licenseCodeDraft = '';
    let licenseBusy = false;
    let licenseMessage = '';

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function button(label, onClick, className = '') {
        const node = element('button', `btn ${className}`.trim(), label);
        node.type = 'button';
        node.addEventListener('click', onClick);
        return node;
    }

    function slider(configKey, labelKey, min, max, step, format) {
        const wrapper = element('div', 'slider-row');
        const header = element('div', 'slider-head');
        const label = element('span', 'row-label', i18n.t(labelKey));
        const value = element('output', 'slider-value', format(config[configKey]));
        header.append(label, value);

        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(min);
        input.max = String(max);
        input.step = String(step);
        input.value = String(config[configKey]);
        input.addEventListener('input', () => {
            config[configKey] = Number(input.value);
            value.textContent = format(config[configKey]);
        });

        wrapper.append(header, input);
        return wrapper;
    }

    function toggle(configKey, labelKey, onChange) {
        const wrapper = element('label', 'toggle-row');
        const label = element('span', 'row-label', i18n.t(labelKey));
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = Boolean(config[configKey]);
        input.addEventListener('change', () => {
            config[configKey] = input.checked;
            onChange?.(input.checked);
        });
        const track = element('span', 'toggle-track');
        wrapper.append(label, input, track);
        return wrapper;
    }

    function selectRow(labelKey, options, value, onChange) {
        const row = element('div', 'row');
        row.append(element('span', 'row-label', i18n.t(labelKey)));

        const select = document.createElement('select');
        for (const [optionValue, optionLabelKey] of options) {
            const option = document.createElement('option');
            option.value = optionValue;
            option.textContent = i18n.t(optionLabelKey);
            select.append(option);
        }
        select.value = value;
        select.addEventListener('change', () => onChange(select.value));
        row.append(select);

        return row;
    }

    function group(key, labelKey, children) {
        const details = element('details', 'group');
        details.dataset.group = key;

        const summary = element('summary', 'group-title', i18n.t(labelKey));
        const body = element('div', 'group-body');
        body.append(...children);
        details.append(summary, body);

        return details;
    }

    function gestureStatusText() {
        switch (gestureState.status) {
            case 'loading':
                return i18n.t('gestureLoading');
            case 'on':
                return i18n.t('gestureOn');
            case 'error':
                return `${i18n.t('gestureError')}: ${gestureState.message || ''}`.trim();
            case 'off':
                return i18n.t('gestureOff');
            default:
                return i18n.t('gestureIdle');
        }
    }

    function updateGestureStatus() {
        if (gestureCheckbox) {
            gestureCheckbox.checked = Boolean(gestureState.enabled)
                || gestureState.status === 'loading';
        }
        if (gestureStatusElement) {
            gestureStatusElement.textContent = gestureStatusText();
            gestureStatusElement.dataset.state = gestureState.status;
        }
    }

    function applyVisibility() {
        root.hidden = !visible;
        if (openButton) {
            openButton.hidden = visible;
            openButton.setAttribute('aria-label', i18n.t('expand'));
        }
    }

    function setVisible(value) {
        visible = Boolean(value);
        applyVisibility();
    }

    function toggleVisible() {
        setVisible(!visible);
    }

    function licenseStatusText() {
        const snap = license?.snapshot();
        if (!snap || snap.status === 'unknown') return i18n.t('licenseChecking');
        if (snap.status === 'trial') {
            return i18n.t('licenseTrial').replace('{days}', String(snap.remainingDays ?? 0));
        }
        if (snap.status === 'paid') {
            return snap.expiresAt
                ? i18n.t('licensePaidUntil')
                    .replace('{date}', new Date(snap.expiresAt).toLocaleDateString())
                : i18n.t('licensePaid');
        }
        if (snap.status === 'offline-grace') return i18n.t('licenseGrace');
        return i18n.t('licenseExpired');
    }

    function licenseGroup() {
        const snap = license?.snapshot();
        const status = element('p', 'status', licenseStatusText());
        status.dataset.state = snap?.entitled ? 'on' : 'error';

        const codeInput = document.createElement('input');
        codeInput.type = 'text';
        codeInput.className = 'license-input';
        codeInput.placeholder = i18n.t('licenseCodePlaceholder');
        codeInput.autocomplete = 'off';
        codeInput.spellcheck = false;
        codeInput.value = licenseCodeDraft;
        codeInput.disabled = licenseBusy;
        codeInput.addEventListener('input', () => {
            licenseCodeDraft = codeInput.value;
        });

        const runLicenseAction = async (action, successKey) => {
            if (licenseBusy || !license) return;
            licenseBusy = true;
            licenseMessage = '';
            render();
            try {
                await action();
                licenseCodeDraft = '';
                licenseMessage = i18n.t(successKey);
                onLicenseMessage?.(licenseMessage);
            } catch (error) {
                licenseMessage = error?.message ? String(error.message) : String(error);
                onLicenseMessage?.(licenseMessage);
            } finally {
                licenseBusy = false;
                render();
            }
        };

        const activateButton = button(
            licenseBusy ? i18n.t('licenseBusy') : i18n.t('licenseActivate'),
            () => runLicenseAction(
                () => license.activate(licenseCodeDraft),
                'licenseActivated',
            ),
            'primary',
        );
        activateButton.disabled = licenseBusy;

        const row = element('div', 'license-row');
        row.append(codeInput, activateButton);

        const children = [status, row];
        if (snap?.hasDeviceToken && (snap.status === 'paid' || snap.status === 'offline-grace')) {
            const deactivateButton = button(
                i18n.t('licenseDeactivate'),
                () => runLicenseAction(() => license.deactivate(), 'licenseDeactivated'),
                'wide',
            );
            deactivateButton.disabled = licenseBusy;
            children.push(deactivateButton);
        }
        if (licenseMessage) {
            children.push(element('p', 'status', licenseMessage));
        }
        children.push(element('p', 'note', i18n.t('licenseNote')));
        const sourceLink = element('a', 'license-source', i18n.t('licenseSource'));
        sourceLink.href = 'https://github.com/Meteorkid/floatlight';
        sourceLink.target = '_blank';
        sourceLink.rel = 'noopener noreferrer';
        children.push(sourceLink);

        const licenseDetails = group('license', 'license', children);
        const summary = licenseDetails.querySelector('summary');
        if (summary) {
            summary.textContent = `${i18n.t('license')} · ${licenseStatusText()}`;
        }
        return licenseDetails;
    }

    function render() {
        const openGroups = new Set(
            Array.from(root.querySelectorAll('details[data-group][open]'))
                .map((node) => node.dataset.group),
        );
        const previousPanel = root.querySelector('.panel');
        const previousScroll = previousPanel ? previousPanel.scrollTop : 0;

        root.replaceChildren();

        const panel = element('section', 'panel glass');

        const header = element('header', 'panel-header');
        const titles = element('div', 'titles');
        titles.append(
            element('h1', 'title', i18n.t('title')),
            element('p', 'subtitle', i18n.t('subtitle')),
        );

        const headerActions = element('div', 'header-actions');
        const collapseButton = element('button', 'icon-btn', '–');
        collapseButton.type = 'button';
        collapseButton.title = i18n.t('collapse');
        collapseButton.setAttribute('aria-label', i18n.t('collapse'));
        collapseButton.addEventListener('click', () => setVisible(false));

        const languageButton = button(i18n.t('language'), () => {
            i18n.toggle();
            render();
        }, 'lang');
        headerActions.append(collapseButton, languageButton);
        header.append(titles, headerActions);

        const qualityRow = selectRow(
            'quality',
            Object.keys(DYE_QUALITY).map((key) => [key, key]),
            config.quality,
            (value) => {
                config.quality = value;
                config.dyeResolution = DYE_QUALITY[value];
                onQualityChange?.();
            },
        );

        const simResolutionRow = selectRow(
            'simResolution',
            SIM_RESOLUTIONS.map((resolution) => [String(resolution), String(resolution)]),
            String(config.simResolution),
            (value) => {
                config.simResolution = Number(value);
                onQualityChange?.();
            },
        );

        const sliders = element('div', 'sliders');
        sliders.append(
            slider('densityDissipation', 'densityDissipation', 0, 4, 0.05, (value) => value.toFixed(2)),
            slider('velocityDissipation', 'velocityDissipation', 0, 4, 0.05, (value) => value.toFixed(2)),
            slider('pressure', 'pressure', 0, 1, 0.01, (value) => value.toFixed(2)),
            slider('curl', 'curl', 0, 50, 1, (value) => value.toFixed(0)),
            slider('splatRadius', 'radius', 0.01, 1, 0.01, (value) => value.toFixed(2)),
            slider('pressureIterations', 'iterations', 5, 40, 1, (value) => value.toFixed(0)),
        );

        const toggles = element('div', 'toggles');
        toggles.append(
            toggle('shading', 'shading'),
            toggle('colorful', 'colorful'),
            toggle('waterMode', 'water', (enabled) => {
                if (enabled) {
                    config.savedColorful = config.colorful;
                    config.colorful = false;
                } else {
                    config.colorful = config.savedColorful ?? true;
                }
                render();
            }),
            toggle('paused', 'pause'),
        );

        const bloomGroup = group('bloom', 'bloom', [
            toggle('bloom', 'enabled'),
            slider('bloomIntensity', 'intensity', 0.1, 2, 0.05, (value) => value.toFixed(2)),
            slider('bloomThreshold', 'threshold', 0, 1, 0.01, (value) => value.toFixed(2)),
        ]);

        const sunraysGroup = group('sunrays', 'sunrays', [
            toggle('sunrays', 'enabled'),
            slider('sunraysWeight', 'weight', 0.3, 1, 0.05, (value) => value.toFixed(2)),
        ]);

        const backgroundModeRow = selectRow(
            'bgMode',
            [['black', 'bgBlack'], ['white', 'bgWhite'], ['camera', 'bgCamera']],
            config.backgroundMode,
            (value) => onBackgroundMode?.(value),
        );

        const backgroundRow = element('div', 'row');
        backgroundRow.append(element('span', 'row-label', i18n.t('bgColor')));
        const backgroundInput = document.createElement('input');
        backgroundInput.type = 'color';
        backgroundInput.value = config.background;
        backgroundInput.addEventListener('input', () => onBackgroundColor?.(backgroundInput.value));
        backgroundRow.append(backgroundInput);

        const captureGroup = group('capture', 'capture', [
            backgroundModeRow,
            backgroundRow,
            button(i18n.t('screenshot'), () => onScreenshot?.(), 'wide'),
        ]);

        const gestureToggle = element('label', 'toggle-row');
        gestureToggle.append(element('span', 'row-label', i18n.t('enableGesture')));
        gestureCheckbox = document.createElement('input');
        gestureCheckbox.type = 'checkbox';
        gestureCheckbox.checked = Boolean(gestureState.enabled)
            || gestureState.status === 'loading';
        gestureCheckbox.addEventListener('change', () => onGestureToggle?.());
        gestureToggle.append(gestureCheckbox, element('span', 'toggle-track'));

        gestureStatusElement = element('p', 'status', gestureStatusText());
        gestureStatusElement.dataset.state = gestureState.status;

        const gestureGroup = group('gesture', 'gesture', [
            gestureToggle,
            gestureStatusElement,
            element('p', 'note', i18n.t('gestureHint')),
        ]);

        const actions = element('div', 'actions');
        actions.append(
            button(i18n.t('random'), () => solver.randomSplats(5 + Math.floor(Math.random() * 20)), 'primary'),
            button(i18n.t('clear'), () => solver.clear()),
        );

        panel.append(
            header,
            qualityRow,
            simResolutionRow,
            sliders,
            toggles,
            bloomGroup,
            sunraysGroup,
            captureGroup,
            gestureGroup,
            licenseGroup(),
            actions,
            element('p', 'hint', i18n.t('shortcuts')),
        );
        root.append(panel);

        root.querySelectorAll('details[data-group]').forEach((node) => {
            if (openGroups.has(node.dataset.group)) node.open = true;
            // 试用结束时把激活入口展开，确保用户找得到；其余时候不抢面板空间。
            if (node.dataset.group === 'license' && license && !license.snapshot().entitled) {
                node.open = true;
            }
        });

        const panelNode = root.querySelector('.panel');
        if (panelNode) panelNode.scrollTop = previousScroll;

        applyVisibility();
    }

    openButton?.addEventListener('click', () => setVisible(true));

    render();

    return {
        render,
        sync: render,
        toggleVisible,
        setVisible,
        updateGestureStatus,
    };
}
