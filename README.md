# 有序 · 计划管家

个人用的计划应用：随手记、自动归类与排程、作息、每周回顾。

- 电脑：用浏览器打开 https://brucexu-zong.github.io/youxu/ ，可以“安装”成独立应用。
- 安卓手机：下载 https://brucexu-zong.github.io/youxu/youxu.apk 安装。

这个仓库只有应用本身（网页和安卓外壳的源码），不含任何个人数据。数据保存在使用者自己的设备上，同步时先在本机加密。

## 今日事（iPhone 简化版）

给家人用的 iPhone 待办日历：记事、每天的待办做完划掉、日/周/月视图。

- 打开：用 Safari 打开 https://brucexu-zong.github.io/youxu/jinri/ ，点地址栏右边「···」→「分享」→「添加到主屏幕」。
- 记录只保存在手机上，不上传；第一次打开后不联网也能用。有网时每天读取一次国务院公布的放假和调休安排，标在日历上（只读取）。
- 源码在 `jinri-src/`（`OUT=../jinri node build.js` 生成 `jinri/`）。每天自动核对日历是否正确（`jinri-src/test/calcheck.*`，见 `.github/workflows/jinri-check.yml`）。
