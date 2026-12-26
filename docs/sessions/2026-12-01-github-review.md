# GitHub 同类调研与实现优化

- https://github.com/KelvinW918/digital-twin-threejs ：仓库库存状态着色、点击信息与镜头控制；当前项目已有这些能力。仅查看公开仓库说明，未复制源码。
- https://github.com/jiaxiantao/3d-express-warehouse ：程序化货架、货位状态映射及筛选。可借鉴状态筛选方向，尚未移植。
- https://github.com/pmndrs/react-three-fiber/blob/master/docs/advanced/scaling-performance.mdx ：按需渲染、实例复用、减少资源重建。当前已有 demand；本轮补齐横梁数据引用稳定性。

落地：interior.tsx 删除旧逐架横梁及层数扫描，连续横梁 useMemo 缓存；立柱/护脚只依赖 racks，避免库存变化触发不必要的重算。
验证：32 项测试和构建通过。未复制第三方代码或资源，未量化帧率提升。
后续：状态筛选、选中对象聚焦和真实 GPU 帧率基准另行实施；本轮不声称已经加入。

完整浏览器冒烟 exit 0，errors=[]，临时服务进程树已清理。
