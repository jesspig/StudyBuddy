/**
 * 数据契约版本，对应 IF-04 的 `state.json.schemaVersion`。
 *
 * v2 与 v1 的差异（见 `discussions/2026-11-02-data-model-v2.md`）：
 * 去掉 `learning` 快照与双向冗余，学习状态改为查询时实时计算。
 * 迁移与读写实现落在 T-05，这里先固定版本号这个唯一真相。
 */
export const SCHEMA_VERSION = 2;
