# 浮光 / Floatlight — 独立实现规格说明

版本：0.2  
日期：2026-11-21  
状态：功能对齐里程碑

## 1. 目标

浮光（Floatlight）是一个从零编写的实时 WebGL2 流体模拟项目。目标是完整覆盖原 WebGL-Fluid-Simulation 的可视与交互功能，同时保证：

- 不依赖、不包含、不复制 Pavel Dobryakov 的 WebGL-Fluid-Simulation 源码、着色器或素材。
- 不使用其 git 历史；本项目为全新仓库。
- 代码结构、命名、UI 与资源均为本项目自有。
- 可在无构建工具的情况下直接以静态服务器运行。

功能范围：核心流体求解、Bloom、Sunrays、抖动噪声、黑/白/摄像头背景、鼠标/多点触控、MediaPipe 手势控制、参数面板、中英双语、截图、键盘快捷键。

## 2. 合规与来源

算法依据公开文献独立实现：

- Jos Stam, *Stable Fluids* (SIGGRAPH 1999).
- Jos Stam, *Real-Time Fluid Dynamics for Games* (2003).
- Mark Harris, *Fast Fluid Dynamics for Games*, GPU Gems Chapter 38 (2004).
- Fedkiw, Stam, Jensen, *Visual Simulation of Smoke* (SIGGRAPH 2001) — 涡旋约束。
- GPU Gems 3, Chapter 38 / 相关 Bloom 与径向模糊公开资料。

实现说明：

- 着色器依据上述文献中的方程编写，未复制上游项目的着色器文本、注释或资源。
- 未使用上游仓库的图片、字体、logo、截图或第三方打包文件。
- 抖动纹理为运行时生成的程序化噪声，不使用上游的 `LDR_LLL1_0.png`。
- 手势控制按需加载 MediaPipe Hands（CDN，Apache-2.0），不把其代码打包进本仓库。
- 本文档是开发规格与来源记录，不构成法律意见。

## 3. 技术选型与运行

| 项目 | 选择 |
|---|---|
| 图形 API | WebGL2 |
| 着色器 | GLSL ES 3.00 |
| 语言 | 原生 JavaScript ES Modules |
| 构建 | 无构建，静态文件直接运行 |
| 渲染目标 | RGBA16F + `EXT_color_buffer_float` |
| 核心依赖 | 无 |
| 可选依赖 | MediaPipe Hands（仅手势开启时从 CDN 加载） |
| UI | 原生 DOM + CSS，液态玻璃风格 |
| 交互 | Pointer Events + Keyboard + MediaPipe Hands |
| 背景 | 2D Canvas 摄像头层 + CSS 水雾层 |

运行方式：

```bash
cd floatlight
python3 -m http.server 4174
# 或 npm start
```

浏览器打开 `http://localhost:4174`。若端口被占用，可自行更换端口。需要支持 WebGL2 与 `EXT_color_buffer_float` 的浏览器；摄像头与手势需要 HTTPS 或 localhost 以及用户授权。

## 4. 模块结构

```text
floatlight/
├── index.html
├── styles.css
├── package.json
├── SPEC.md
└── src/
    ├── main.js
    ├── config.js
    ├── core/
    │   ├── background.js
    │   ├── colors.js
    │   ├── gesture.js
    │   ├── gl-utils.js
    │   ├── input.js
    │   ├── pass.js
    │   ├── solver.js
    │   └── targets.js
    ├── shaders/
    │   └── index.js
    └── ui/
        ├── i18n.js
        └── panel.js
```

职责：

| 模块 | 职责 |
|---|---|
| `main.js` | 启动、上下文检查、主循环、键盘、截图、模块装配 |
| `config.js` | 默认参数、画质分级、移动端初始值 |
| `core/background.js` | 黑/白/摄像头背景、摄像头流生命周期、镜像绘制 |
| `core/gesture.js` | MediaPipe Hands、手指追踪、捏合、五指溅射 |
| `core/gl-utils.js` | 着色器编译、程序链接、全屏 VAO |
| `core/targets.js` | RenderTarget / DoubleTarget 封装 |
| `core/pass.js` | 全屏 Pass 基类与 uniform 分发 |
| `core/solver.js` | 流体管线、Bloom/Sunrays、splat、resize、render |
| `core/input.js` | Pointer Events → UV → splat |
| `core/colors.js` | HSV 调色与染料强度 |
| `shaders/index.js` | 顶点/片元着色器源码 |
| `ui/i18n.js` | 中英文本与语言切换 |
| `ui/panel.js` | 面板构建、分组、手势状态、折叠 |

## 5. 数据流

```text
velocity.read
   │ curl
   ▼
curl ──► vorticity ──► velocity.write ──swap──► velocity.read
   │
   ▼
divergence
   │ scale pressure × PRESSURE
   ▼
pressure × N（Jacobi）
   │ gradient subtract
   ▼
velocity.write ──swap──► velocity.read
   │ advect velocity
   ▼
velocity.write ──swap──► velocity.read
   │ advect dye
   ▼
dye.write ──swap──► dye.read
   │
   ├──► BloomPrefilter → Bloom Mip Chain → BloomFinal → bloom
   ├──► SunraysMask → Sunrays → Blur → sunrays
   └──► Display（dye + bloom + sunrays + dither）→ canvas
```

Splat 直接对 `velocity.read` / `dye.read` 做读改写并写回对应的 write 目标，然后交换双缓冲。

## 6. Pass 规格

| Pass | 输入纹理 | 输出 | 关键 uniform | 作用 |
|---|---|---|---|---|
| Curl | `uVelocity` | `curl` | `uTexelSize` | 标量涡量 |
| Vorticity | `uVelocity`, `uCurl` | 速度 write | `uStrength`, `uDt`, `uTexelSize` | 涡旋约束力 |
| Divergence | `uVelocity` | `divergence` | `uTexelSize` | 速度散度 |
| Scale | `uTexture` | 压力 write | `uValue` | 压力场按 `PRESSURE` 衰减 |
| Pressure | `uPressure`, `uDivergence` | 压力 write | `uTexelSize` | Jacobi 迭代 |
| Gradient | `uPressure`, `uVelocity` | 速度 write | `uTexelSize` | 压力梯度投影 |
| Advection | `uVelocity`, `uSource` | 目标 write | `uTexelSize`, `uDt`, `uDissipation` | 半拉格朗日平流 |
| Splat | `uTarget` | 目标 write | `uPoint`, `uColor`, `uRadius`, `uAspect` | 高斯笔刷注入速度/染料 |
| BloomPrefilter | `uTexture` | `bloomBase` | `uCurve`, `uThreshold` | 高光提取与软膝 |
| BloomBlur | `uTexture` | Bloom mip | `uTexelSize` | 4-tap 下采样/上采样模糊 |
| BloomFinal | `uTexture` | `bloomBase` | `uTexelSize`, `uIntensity` | 最终 Bloom |
| SunraysMask | `uTexture` | `sunraysMask` | — | 亮度映射为 alpha |
| Sunrays | `uTexture` | `sunrays` | `uWeight` | 16 次径向模糊 |
| Blur | `uTexture` | temp/sunrays | `uTexelSize` | 可分离 3-tap 模糊 |
| Display | `uDye`, `uBloom`, `uSunrays`, `uDithering` | 画布 | `uShading`, `uBloomEnabled`, `uSunraysEnabled`, `uTexelSize`, `uDitherScale` | 着色、辉光、光线、抖动、alpha 输出 |

所有 Pass 共用全屏三角形顶点着色器，不依赖顶点缓冲；片元着色器负责全部计算。

## 7. 数据布局与单位

- 模拟、染料、压力、散度、涡量、Bloom、Sunrays 目标均为 `RGBA16F`，`LINEAR` 过滤，`CLAMP_TO_EDGE`。
- 抖动纹理为 `R8`、64×64、`LINEAR`、`REPEAT`。
- UV 原点在画布左下角；输入坐标从 DOM 坐标转换时翻转 Y。
- 速度单位为「模拟网格 texel / 秒」。平流位移为 `dt * velocity * simTexel`。
- 染料与速度可使用不同分辨率；速度场通过线性采样映射到染料网格。
- `dt` 上限为 `1/60 s`，与旧实现一致。
- 模拟网格短边由 `simResolution` 决定；染料网格短边由 `dyeResolution` 决定；长边按画布宽高比推算。
- 显示 Pass 输出 `vec4(color, max(color.r, color.g, color.b))`，利用画布 alpha 让黑/白/摄像头背景透出。

## 8. 着色器数学

平流（半拉格朗日）：

```text
u*(x) = u(x − Δt · v(x))
```

散度与涡量（中心差分）：

```text
div v = ½ [(vx(x+Δx) − vx(x−Δx)) + (vy(y+Δy) − vy(y−Δy))]
ω     = ½ [(vy(x+Δx) − vy(x−Δx)) − (vx(y+Δy) − vx(y−Δy))]
```

涡旋约束：

```text
N = ∇|ω| / (|∇|ω|| + ε)
f = ε_curl · ω · (N_y, −N_x)
```

压力泊松方程（Jacobi）：

```text
p_new = ¼ (p_left + p_right + p_bottom + p_top − div v)
```

压力梯度投影：

```text
v_new = v − ½ (p_right − p_left, p_top − p_bottom)
```

Bloom：

```text
soft = clamp(brightness − (threshold − knee), 0, 2·knee)
prefilter = color · max(soft² / (4·knee), brightness − threshold) / brightness
bloom = linearToGamma(mipChain(prefilter)) · intensity
```

Sunrays：

```text
mask.a = 1 − min(max(brightness · 20, 0), 0.8)
ray    = Σ mask.a(coord − i·dir) · decay^i · weight
```

## 9. 交互

- Pointer Events 统一鼠标、笔、触摸；多指同时绘制。
- 指针按下生成新颜色；移动时按 UV 增量注入速度和染料。
- 速度增量 = UV 增量 × `splatForce`（默认 6000），并按宽高比校正。
- 笔刷半径按旧实现语义：面板值 ÷ 100，横屏时再乘宽高比。
- 颜色由 HSV 生成；`colorful` 开启时每 `1/colorUpdateSpeed` 秒刷新所有活动指针颜色。
- 水纹模式：使用低饱和、低强度近透明色，关闭 `colorful`，不改变背景。
- 键盘：`H` 面板显隐、`G` 手势开关、`P` 暂停、`Space` 随机溅射。
- 手势：MediaPipe Hands，最多 1 只手；追踪伸出的五指，支持捏合时只追踪食指；五指全伸触发 10–25 个随机溅射，冷却 800ms；坐标使用 EMA 平滑（0.65）。

## 10. UI 与国际化

- 面板分组：
  - 主控：画质、模拟分辨率、密度耗散、速度耗散、压力、涡旋强度、笔刷半径、压力迭代。
  - 开关：光照着色、多彩模式、水纹模式、暂停。
  - 辉光：启用、强度、阈值。
  - 光线：启用、权重。
  - 背景与截图：黑/白/摄像头、背景颜色、保存截图。
  - 手势控制：启用手势、状态、权限提示。
  - 动作：随机溅射、清空。
- 画质（染料短边）：高 1024、中 512、低 256、极低 128；移动端默认中。
- 模拟分辨率：32 / 64 / 128 / 256；默认 128。
- 中英双语，选择写入 `localStorage`。
- 截图按短边 512 生成；黑/白模式合成背景色；摄像头模式合成镜像摄像头画面。
- 面板支持折叠按钮与 `H` 键；折叠后右上角显示圆形打开按钮。

## 11. 尺寸、性能与错误处理

- 画布 backing store 按 `devicePixelRatio` 缩放，上限 2。
- 摄像头背景 Canvas 使用 0.5×DPR，CSS 模糊，降低开销。
- 窗口尺寸变化时重建渲染目标；模拟内容不保留。
- 无 WebGL2 或缺少 `EXT_color_buffer_float` 时显示全屏错误层。
- 着色器编译/链接失败时抛出错误并显示日志。
- 摄像头权限失败时回落黑色背景并显示 Toast。
- 手势模型加载失败或摄像头不可用时，手势状态显示错误，面板保持可用。
- 无构建工具；核心无第三方运行时依赖。

## 12. 里程碑

### M1（已完成）

- [x] WebGL2 核心管线
- [x] 速度/染料/压力双缓冲
- [x] 多点触控与鼠标
- [x] 参数面板、中英双语
- [x] 截图
- [x] 水纹模式

### M2（已完成）

- [x] Bloom（预过滤、mip 链、最终合成）
- [x] Sunrays（遮罩、径向模糊、分离模糊）
- [x] 程序化抖动纹理
- [x] 黑/白/摄像头背景
- [x] 摄像头镜像、模糊与水雾层
- [x] MediaPipe 手势控制（多指、捏合、五指溅射）
- [x] 键盘快捷键与面板折叠
- [x] 多彩模式与水纹行为对齐
- [x] 压力衰减与旧版步进顺序对齐
- [x] 截图合成背景/摄像头

### M3（后续）

- [ ] WebGL1 回退（当前刻意仅支持 WebGL2）
- [ ] MediaRecorder 录制
- [ ] 预设保存与 URL 参数
- [ ] 移动端性能自适应
- [ ] 更多视觉主题

### 与旧实现的刻意差异

- 仅支持 WebGL2，不提供 WebGL1 回退。
- 抖动纹理为运行时程序化噪声，不使用旧项目的 `LDR_LLL1_0.png`。
- 不使用旧项目的 logo、截图、字体、`dat.gui` 或 GitHub 链接。
- 面板使用原生 DOM，不引入 `dat.gui`；保留相同的控制项与分组逻辑。
- 摄像头背景直接使用视频流绘制，不依赖 MediaPipe 的 `Camera` 工具。

## 13. 验证清单

- [x] 所有 JS 文件通过 `node --check`
- [x] 页面在 WebGL2 浏览器中加载，无错误层
- [x] 初始随机溅射可见彩色流体
- [x] Bloom 与 Sunrays 可见，开关生效
- [x] 鼠标拖动产生连续轨迹
- [ ] 多指触摸同时产生轨迹（逻辑已实现，未自动化验证）
- [x] 参数面板可调节且即时生效
- [x] 中英切换后标签更新
- [x] 水纹模式只改变流体颜色，不改变背景
- [x] 白色背景模式生效
- [x] `H` 键折叠/恢复面板
- [x] `P` 键暂停（无头浏览器实测）
- [x] 摄像头模式（假摄像头实测成功；拒绝权限时回落黑色背景并显示 Toast）
- [x] 手势控制（假摄像头 + MediaPipe CDN 实测开启成功；拒绝权限时显示错误状态）
- [x] 截图下载（实测触发 PNG 下载，短边 512）
- [ ] 窗口缩放后画面比例正确（逻辑已实现，未自动化验证）

## 14. 许可证

本项目以 GNU Affero General Public License v3.0（AGPL-3.0-only）发布，版权归 Meteorkid 所有。完整文本见 [LICENSE](LICENSE)，版权声明见 [NOTICE](NOTICE)。

- 通过网络使用修改后的版本时，需要按 AGPL 第 13 条向用户提供对应源代码。
- 本项目代码为独立实现，不包含原上游代码；原上游项目若继续分发，仍需遵守其 MIT 许可。
- MediaPipe Hands 为独立的第三方组件，遵循 Apache-2.0。
