<div align="center">

# 🌿 Micro-Landscape · 古法桌面生态缸

**把一口会呼吸的 3D 古法生态水缸放在桌角——你的每一次敲击，都化作阳光、雨露与养料。**

*A procedural 3D desktop micro-landscape aquarium built with Three.js & Tauri v2 — zero external 3D models, pure transparent overlay, alive with every keystroke.*

[![Release](https://img.shields.io/github/v/release/STDwang/Micro-landscape?style=flat-square&color=52b788)](https://github.com/STDwang/Micro-landscape/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11-2d6a4f?style=flat-square)](https://github.com/STDwang/Micro-landscape/releases/latest)
[![Size](https://img.shields.io/badge/Single%20EXE-~6.6%20MB-d4a373?style=flat-square)](https://github.com/STDwang/Micro-landscape/releases/latest)
[![Tech](https://img.shields.io/badge/Three.js%20%2B%20Tauri%20v2-WebGL2-1b4332?style=flat-square)](#技术架构)

<br />

<img src="docs/screenshots/preview.png" alt="Micro-Landscape 古法桌面生态缸实机截图" width="760" />

<br />

**[⬇️ 下载 Windows 绿色单文件版 (v0.1.0)](https://github.com/STDwang/Micro-landscape/releases/latest)**

</div>

---

## ✨ 这是什么？

**Micro-Landscape** 是一款极简、治愈、零打扰的 **3D 透明悬浮桌面生态缸伴侣**。

- **零常驻 UI**：平时桌面上只有这口沐浴在暖光里的古法黑陶水缸，没有任何丑陋边框、按钮或广告。
- **输入即养料**：你在 VSCode、浏览器或微信里敲键盘、按空格、敲回车、点鼠标，一枚枚泛着柔光的荧光字符会飘落入缸，触水瞬间迸发轻盈星光并奏响东方五声音阶水琴音，化作光尘养料与水草氧气微气泡。
- **美好总是霎那**：随着不断输入，水缸会从底床、漫升水面、白洗脸巾、丝状橙红苔藓、青苔三石与老沉木，一步步平滑演变至天胡荽爆盆、左右外壁垂蔓瀑布垂落、巅峰绽放小白花；停手一段时间后，时钟轻轻逆时针倒转，垂蔓缓缓收回。
- **呼吸式自动天气与白噪音**：默认静谧深夜（萤火虫 + 夏夜虫鸣）→ 10 秒无输入自动渐起物理细雨（雨滴撞击水面产生对应大小水花与涟漪 + 绵密雨声）→ 持续输入 10 秒后雨过天晴（暖阳 + 蓝尾豆娘点水逗鱼 + 远鸟鸣）。

---

## 🎮 桌角极简操作指南

| 操作 | 效果 |
| :--- | :--- |
| **左键按住拖动** | 丝滑拖着生态缸摆放到屏幕任意角落 |
| **左键单击** | 激起涟漪，触发小鱼优雅跃出水面 |
| **左键双击水面** | 撒下 5 颗缓慢下沉的微鱼粮，全缸小鱼游聚抢食 |
| **鼠标中键拖动** | 360° 旋转欣赏生态缸立体景深与水底造景 |
| **鼠标滚轮** | 等比无边界缩放透明窗口本身（300px ~ 860px，绝不裁切画面） |
| **鼠标轻扫草丛** | 柔顺拨开缸沿天胡荽叶片与橙红丝状苔藓，扬起金色微光孢子 |
| **鼠标右键** | 打开极简参数菜单（调节生长速度/回溯等待/垂蔓回缩/暖光氛围、荧光落字开关、白噪音开关、定格拍立得留念、重置空缸、置顶与退出） |

---

## 📥 快速下载与使用（Windows）

前往 [**Releases 页面**](https://github.com/STDwang/Micro-landscape/releases/latest) 下载 `MicroLandscape-v0.1.0-win-x64.zip`（或直接下载单文件 `micro-landscape.exe`，仅约 **6.6 MB**，解压即用，无需安装）。

> **提示**：
> - 仅需 Windows 10 / 11（系统自带 Edge WebView2）。
> - 因个人开源项目未购买商业代码签名证书，首次双击若弹出 Windows SmartScreen 提示，点击 **「更多信息 → 仍要运行」** 即可。

---

## 🔒 隐私与性能承诺

- **100% 本地离线运行**：零网络请求、零遥测、零云端上报。
- **不记录任何按键内容**：桌面端全局输入监听（见 [`src-tauri/src/main.rs`](src-tauri/src/main.rs)）仅实时触发屏幕 0.9 秒的荧光落字动画与成长脉冲，**绝不落盘、绝不记录任何输入日志**，也可在右键菜单一键关闭「荧光落字入缸」。
- **低功耗桌角常驻**：静置 10 秒后渲染循环自动从 60fps 降至 30fps 省电。

---

## 🛠 技术架构

- **前端渲染**：React 19 + TypeScript + Vite + Three.js (WebGL2) + 自定义 GLSL 着色器
  - 零外部 `.glb` 模型与静态贴图，全部几何体、PBR 纹理（鱼鳞/翅脉/黑陶/木纹/洗脸巾）与 Web Audio 音景均 100% 程序化实时生成
  - Beer-Lambert 水下景深吸收、流动折射焦散、6,480 根丝状苔藓 InstancedMesh、非完整约束鱼群游动与跃水物理
- **桌面外壳**：Tauri v2（Rust 原生无边框透明置顶窗 + 轻量全局键鼠监听）

---

## 💻 本地开发与自行打包

```bash
# 1. 安装前端依赖
npm install --legacy-peer-deps

# 2. 启动纯浏览器开发预览（支持 ?mode=window / ?demo=full / ?stage=0）
npm run dev

# 3. 运行类型检查与模拟引擎单元测试
npm run lint
npx tsx --test src/sim/simulation.test.ts

# 4. 编译单文件 Windows 桌面悬浮 exe（需本地已安装 Rust / Cargo）
npm run build:exe
# 产物位置：src-tauri/target/release/micro-landscape.exe
```

---

<div align="center">

如果这口桌角小生态缸曾陪伴过你的深夜代码时光，欢迎点一颗 ⭐ **Star**！

</div>
