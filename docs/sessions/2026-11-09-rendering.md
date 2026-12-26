# 2026-11-09 渲染优化

现状：持续绘制阴影，软件渲染下截图和刷新较慢；近景标签放大遮挡。
调整：Canvas demand 渲染，飞镜头和叉车期间主动 invalidate；标签按距离限制屏幕大小。
考量：保留实时交互和叉车动画，减少静止画面绘制；保留货位 InstancedMesh 的 frustumCulled=false。
验证：29 tests、build、HTTP 200、browser-smoke 全部通过，控制台 errors=[]；近景截图已检查。
测试资源：内存数据库，本次 API/Vite 进程树全部停止；未改生产库存，未 commit。
待验证：前端覆盖率、窄屏、真实 GPU 性能基准。
