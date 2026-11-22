const TEXT = {
    zh: {
        title: '浮光',
        subtitle: '独立 WebGL2 流体模拟',
        quality: '画质',
        high: '高',
        medium: '中',
        low: '低',
        veryLow: '极低',
        simResolution: '模拟分辨率',
        densityDissipation: '密度耗散',
        velocityDissipation: '速度耗散',
        pressure: '压力',
        curl: '涡旋强度',
        radius: '笔刷半径',
        iterations: '压力迭代',
        shading: '光照着色',
        colorful: '多彩模式',
        water: '水纹模式',
        pause: '暂停模拟',
        random: '随机溅射',
        clear: '清空画布',
        screenshot: '保存截图',
        hint: '拖动鼠标或手指，多指可同时绘制',
        shortcuts: 'H 面板 · G 手势 · P 暂停 · 空格 溅射',
        language: 'EN',
        errorTitle: '无法启动',
        bloom: '辉光',
        sunrays: '光线',
        enabled: '启用',
        intensity: '强度',
        threshold: '阈值',
        weight: '权重',
        capture: '背景与截图',
        bgMode: '背景模式',
        bgBlack: '黑色',
        bgWhite: '白色',
        bgCamera: '摄像头',
        bgColor: '背景颜色',
        gesture: '手势控制',
        enableGesture: '启用手势',
        gestureIdle: '未启用',
        gestureLoading: '正在加载手势模型…',
        gestureOn: '手势已开启',
        gestureOff: '手势已关闭',
        gestureError: '手势不可用',
        gestureHint: '需要摄像头权限；五指张开触发溅射',
        cameraError: '无法访问摄像头，请检查权限',
        collapse: '收起面板',
        expand: '展开面板',
    },
    en: {
        title: 'Floatlight',
        subtitle: 'Independent WebGL2 fluid simulation',
        quality: 'Quality',
        high: 'High',
        medium: 'Medium',
        low: 'Low',
        veryLow: 'Very low',
        simResolution: 'Sim resolution',
        densityDissipation: 'Density dissipation',
        velocityDissipation: 'Velocity dissipation',
        pressure: 'Pressure',
        curl: 'Vorticity',
        radius: 'Brush radius',
        iterations: 'Pressure iterations',
        shading: 'Shading',
        colorful: 'Colorful',
        water: 'Water mode',
        pause: 'Pause',
        random: 'Random splats',
        clear: 'Clear',
        screenshot: 'Save image',
        hint: 'Drag with mouse or fingers. Multi-touch supported.',
        shortcuts: 'H panel · G gesture · P pause · Space splat',
        language: '中文',
        errorTitle: 'Unable to start',
        bloom: 'Bloom',
        sunrays: 'Sunrays',
        enabled: 'Enabled',
        intensity: 'Intensity',
        threshold: 'Threshold',
        weight: 'Weight',
        capture: 'Background & capture',
        bgMode: 'Background',
        bgBlack: 'Black',
        bgWhite: 'White',
        bgCamera: 'Camera',
        bgColor: 'Background color',
        gesture: 'Gesture control',
        enableGesture: 'Enable gesture',
        gestureIdle: 'Idle',
        gestureLoading: 'Loading hand model…',
        gestureOn: 'Gesture is on',
        gestureOff: 'Gesture is off',
        gestureError: 'Gesture unavailable',
        gestureHint: 'Camera permission required. Open five fingers to splash.',
        cameraError: 'Unable to access the camera. Check permissions.',
        collapse: 'Collapse panel',
        expand: 'Expand panel',
    },
};

export class I18n {
    constructor(defaultLang = 'zh') {
        let savedLang = null;
        try {
            savedLang = localStorage.getItem('floatlight-lang');
        } catch (error) {
            savedLang = null;
        }

        this.lang = savedLang || defaultLang;
        if (!TEXT[this.lang]) this.lang = 'zh';
        document.documentElement.lang = this.lang === 'zh' ? 'zh-CN' : 'en';
        document.title = this.t('title');
    }

    t(key) {
        return TEXT[this.lang][key] ?? key;
    }

    toggle() {
        this.lang = this.lang === 'zh' ? 'en' : 'zh';
        try {
            localStorage.setItem('floatlight-lang', this.lang);
        } catch (error) {
            // 隐私模式下不可写时仅切换当前会话语言。
        }
        document.documentElement.lang = this.lang === 'zh' ? 'zh-CN' : 'en';
        document.title = this.t('title');
        return this.lang;
    }
}
