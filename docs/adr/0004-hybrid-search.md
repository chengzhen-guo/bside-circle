# ADR-0004 混合检索：关键词 + 向量，可插拔 Embedding

- 状态：Accepted（2026-12-06）
- 背景：内容中英混合，Postgres 默认全文检索对中文分词效果差；尚无 embedding 供应商。
- 决策：
  - 关键词通道：对标题/正文/标签做 n-gram 级匹配（中文按字二元组，英文按词），在应用层打分；候选集先由数据库按可见性、状态、频道、地区过滤。
  - 向量通道：`posts.embedding vector(256)`（pgvector）。默认 `HashingEmbedder`（确定性特征哈希，无外部调用），接口 `Embedder` 可替换为真实模型。
  - 最终得分 = 关键词 × 0.6 + 向量余弦 × 0.4，再叠加地区、时间、时效因子（见 `src/search/rank.ts`）。
- 后果：无外部依赖即可得到可解释的排序；规模增大后可将关键词通道换成 pg_trgm / Meilisearch，向量换成真实 embedding，只需替换实现。所有检索入口统一执行可见性与删除过滤（验收 #4）。
