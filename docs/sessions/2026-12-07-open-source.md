# 2026-12-07 GitHub 检索与复用

## 筛选
- https://github.com/jiaxiantao/3d-express-warehouse ：README 的货位面板含容量条，作为 UI 交互参考；本项目自主实现原生 meter，未复制其代码或素材。
- https://github.com/Alibadloo/WarehouseDigitalTwin ：实时状态、筛选、SignalR/AI 方案；当前本地 SQLite 不引入其后端。
- https://github.com/hiobuy/warehouse-journey-3d ：包裹旅程展示；本项目继续使用真实单据驱动的叉车流程。
- https://github.com/kengcc/3D-Warehouse-Dashboard ：仓储运营原型与模拟遥测；不整合模拟指标。

## 实际复用
https://github.com/pmndrs/drei/blob/master/src/core/AdaptiveDpr.tsx
直接 import 已安装 @react-three/drei 的 AdaptiveDpr，不复制源码、不升级依赖。已核对本地组件实现、OrbitControls regress 类型与 MIT LICENSE（Copyright 2020 react-spring）。许可证随现有依赖保留。

现状：固定 DPR，在镜头移动时同样以完整分辨率绘制。
调整：performance min=0.75、max=1、debounce=250；OrbitControls regress 触发 AdaptiveDpr 临时降采样，停止后恢复原 DPR，保留 demand 渲染。
考量：用已有上游组件承担恢复和卸载处理，无需自行维护定时器。暂未测真实 GPU 帧率，不能宣称量化提速。

货位面板容量条使用 qty/capacity，原生 meter 自带可访问语义，不改库存规则。

验证：33 项测试、类型检查、build、完整浏览器回归 exit 0；errors=[]，入库数量/刷新/取消断言通过。测试服务进程树已清理。
