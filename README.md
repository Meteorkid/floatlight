# 浮光 / Floatlight

独立实现的 WebGL2 流体模拟：辉光（bloom）、光线（sunrays）、摄像头背景与手势控制。

## 运行

```bash
npm start
# 打开 http://localhost:4174
```

纯静态站点，无构建步骤。规格见 [SPEC.md](./SPEC.md)。

## 许可证与官方托管版激活（请先读这一段）

本项目以 **AGPL-3.0-only** 开源，见 [LICENSE](./LICENSE) 与 [NOTICE](./NOTICE)。

官方托管版提供 7 天试用，之后可用激活码解锁附加功能（手势控制、摄像头背景、截图导出；核心流体模拟始终可用）。这笔费用对应的是**官方托管构建、托管服务与支持权益**，不是购买源码权利：

- 你可以依法取得、fork、修改、自行部署本项目源码，也可以在自己的版本里去掉激活门——激活机制不限制 AGPL 授予的任何权利，买家同样可以合法 fork 并移除激活门。
- 分发修改版，或通过网络向用户提供修改版时，须按 AGPL-3.0 提供对应源码并以同一许可证授权（包括 AGPL 第 13 条的网络使用源码提供义务）。
- 官方托管版建议价 **¥6.9 买断（待确认）**，一枚激活码最多绑定 3 台设备，可在软件内解绑本机后换设备激活。

### 试用与激活行为

- 首次启动自动开通 7 天试用（`productId: webgl-fluid-sim`）；连不上授权服务时先给本地试用，联网后以服务端记录为准。
- 试用到期只锁定附加功能；核心模拟、已有数据、设置与激活入口全部保留，不删数据。
- 已激活设备启动时刷新授权租约；联网失败不误锁，租约过期后有 3 天离线宽限。
- 激活码只在输入时发送给授权服务校验，本地不保存激活码原文；本地只存设备标识、设备令牌与租约到期时间。
- 错误提示为中文，包括激活码无效、已绑满 3 台、试用结束、服务暂未开通等。

### 授权服务配置

默认授权服务为 `https://www.imagentx.top`，接口为
`POST /api/software-licenses/{trial,activate,refresh,deactivate}`。
自部署或联调时可在页面脚本加载前覆盖 base URL（不要把任何密钥写进前端）：

```html
<script>
  window.FLOATLIGHT_LICENSE_API_BASE_URL = 'https://your-license-host.example';
</script>
```

## 开发

```bash
npm test    # node --test，授权逻辑单元测试
npm run check
```
