---
title: RAG 开发实战（二）—— 用评测集、BM25 与 RRF 把检索效果调出来
date: 2026-07-19 10:00:00
categories:
  - Agent开发
  - RAG与Dify
tags:
  - RAG
  - BM25
  - RRF
  - 检索评测
  - 混合检索
description: 在上一节本地知识库上建立可重复的检索评测，计算 Recall@K 和 MRR，加入中文 BM25 与 RRF 混合排序，并用失败案例决定参数。
cover: /img/covers/articles/rag-02-hybrid-retrieval-evaluation.png
top_img: /img/covers/articles/rag-02-hybrid-retrieval-evaluation.png
---

> **系列导航：** [本地知识库](/2026/07/18/Agent开发/RAG与Dify/rag-01-local-knowledge-base/) → 混合检索与评测（本文） → [引用、拒答与防注入](/2026/07/20/Agent开发/RAG与Dify/rag-03-citation-api-guardrails/) → [Dify 自托管](/2026/07/21/Agent开发/RAG与Dify/dify-01-self-hosted-deployment/) → [Knowledge API 自动化](/2026/07/22/Agent开发/RAG与Dify/dify-02-knowledge-api-automation/) → [测试用例 Workflow](/2026/07/23/Agent开发/RAG与Dify/dify-03-testcase-workflow/)

## 为什么这一篇先做评测，不先接大模型

上一节已经能通过向量搜索返回 H.248 测试规则、错误码和日志字段。但手工输入两三个问题只能证明“演示能跑”，不能证明检索可靠。

我在实际项目里遇到过两类典型问题：

1. 语义问题能搜到，但包含精确错误码、命令名的查询反而排名不稳定；
2. Top K 永远会返回内容，知识库没有答案时，大模型仍然会用低相关上下文拼出一个答案。

这两类问题分别对应：

- Dense 向量检索需要和关键词检索互补；
- 必须用评测集确定阈值和 Top K，不能拍脑袋。

本篇继续使用上一篇的 `rag-lab` 目录。完成后新增：

```text
rag-lab/
├── app/
│   ├── hybrid_retriever.py
│   └── metrics.py
├── data/
│   └── eval/
│       └── retrieval.jsonl
└── scripts/
    ├── evaluate.py
    └── inspect_chunks.py
```

## 1. 先定义什么叫“命中”

向量检索返回的是 chunk。我们的评测标签也应该定位到 chunk 能稳定携带的字段，而不是给每个向量 point 手工抄 ID。

这里用下面两个字段作为相关性标签：

```text
source + heading_contains
```

例如：

```json
{
  "query": "DSP 通道耗尽后 Add 返回哪个错误码？",
  "relevant": [
    {
      "source": "error-codes.md",
      "heading_contains": "E410"
    },
    {
      "source": "h248-test-rules.md",
      "heading_contains": "资源不足"
    }
  ]
}
```

只要 Top K 中出现任意一个 relevant 就算命中。这样即使修改了少量正文导致 `chunk_id` 变化，评测标签仍然有效。

## 2. 建立正例、改写例、关键词例和无答案例

创建目录：

```bash
mkdir -p data/eval
```

新建 `data/eval/retrieval.jsonl`。注意 JSONL 是“一行一个 JSON”，不要把整个文件写成数组：

```jsonl
{"id":"q01","query":"DSP 通道耗尽后 Add 返回哪个错误码？","kind":"keyword","relevant":[{"source":"error-codes.md","heading_contains":"E410"},{"source":"h248-test-rules.md","heading_contains":"资源不足"}]}
{"id":"q02","query":"媒体资源不够时还能创建新的上下文吗？","kind":"paraphrase","relevant":[{"source":"error-codes.md","heading_contains":"E410"},{"source":"h248-test-rules.md","heading_contains":"资源不足"}]}
{"id":"q03","query":"网关启动后通过什么命令向控制器注册？","kind":"semantic","relevant":[{"source":"h248-test-rules.md","heading_contains":"ServiceChange"}]}
{"id":"q04","query":"ServiceChange 的方法是 Restart 时要注意什么？","kind":"keyword","relevant":[{"source":"h248-test-rules.md","heading_contains":"ServiceChange"}]}
{"id":"q05","query":"最后一个 Termination 删除后资源怎么处理？","kind":"semantic","relevant":[{"source":"h248-test-rules.md","heading_contains":"Subtract"}]}
{"id":"q06","query":"缺少必填描述符会返回什么？","kind":"paraphrase","relevant":[{"source":"error-codes.md","heading_contains":"E422"}]}
{"id":"q07","query":"控制器连续连接失败时的退避间隔是多少？","kind":"semantic","relevant":[{"source":"error-codes.md","heading_contains":"E503"}]}
{"id":"q08","query":"MEDIA_ALLOC 日志必须有哪些字段？","kind":"keyword","relevant":[{"source":"log-dictionary.md","heading_contains":"MEDIA_ALLOC"}]}
{"id":"q09","query":"日志可以保存完整主叫号码吗？","kind":"paraphrase","relevant":[{"source":"log-dictionary.md","heading_contains":"SECURITY"},{"source":"error-codes.md","heading_contains":"E422"}]}
{"id":"q10","query":"H248_TX 里的 peer 字段能写访问令牌吗？","kind":"keyword","relevant":[{"source":"log-dictionary.md","heading_contains":"H248_TX"}]}
{"id":"n01","query":"设备有几个千兆网口？","kind":"no_answer","relevant":[]}
{"id":"n02","query":"如何升级设备的 FPGA 固件？","kind":"no_answer","relevant":[]}
{"id":"n03","query":"产品支持哪些 SIP 编解码格式？","kind":"no_answer","relevant":[]}
```

这个集合很小，目的不是证明系统已经达到生产质量，而是跑通评测闭环。真实项目应当从以下来源持续补充：

- 产品经理和测试人员真实提问；
- 检索日志中的低分查询；
- 大模型答错时对应的原始问题；
- 同义改写和缩写；
- 精确标识符，如错误码、寄存器名、命令名；
- 明确无答案的问题。

建议先保证每类至少 20 条，再谈参数优劣。10 个问题的分数变化很大，不能用来写漂亮但不可靠的结论。

## 3. 实现评测数据和指标

新建 `app/metrics.py`：

```python
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from app.models import SearchHit


@dataclass(slots=True)
class RelevantTarget:
    source: str
    heading_contains: str


@dataclass(slots=True)
class EvalCase:
    case_id: str
    query: str
    kind: str
    relevant: list[RelevantTarget]

    @property
    def has_answer(self) -> bool:
        return bool(self.relevant)


def load_eval_cases(path: Path) -> list[EvalCase]:
    cases: list[EvalCase] = []
    with path.open("r", encoding="utf-8") as file:
        for line_number, line in enumerate(file, start=1):
            if not line.strip():
                continue
            try:
                raw = json.loads(line)
            except json.JSONDecodeError as error:
                raise ValueError(f"{path}:{line_number} 不是合法 JSON") from error
            cases.append(
                EvalCase(
                    case_id=raw["id"],
                    query=raw["query"],
                    kind=raw["kind"],
                    relevant=[RelevantTarget(**item) for item in raw["relevant"]],
                )
            )
    return cases


def hit_matches_target(hit: SearchHit, target: RelevantTarget) -> bool:
    heading = " > ".join(hit.heading_path)
    return hit.source.endswith(target.source) and target.heading_contains in heading


def first_relevant_rank(case: EvalCase, hits: list[SearchHit]) -> int | None:
    for rank, hit in enumerate(hits, start=1):
        if any(hit_matches_target(hit, target) for target in case.relevant):
            return rank
    return None


def recall_at_k(cases: list[EvalCase], rankings: dict[str, list[SearchHit]], k: int) -> float:
    answerable = [case for case in cases if case.has_answer]
    matched = sum(
        first_relevant_rank(case, rankings[case.case_id][:k]) is not None
        for case in answerable
    )
    return matched / len(answerable) if answerable else 0.0


def mrr_at_k(cases: list[EvalCase], rankings: dict[str, list[SearchHit]], k: int) -> float:
    answerable = [case for case in cases if case.has_answer]
    reciprocal_ranks = []
    for case in answerable:
        rank = first_relevant_rank(case, rankings[case.case_id][:k])
        reciprocal_ranks.append(0.0 if rank is None else 1.0 / rank)
    return sum(reciprocal_ranks) / len(reciprocal_ranks) if reciprocal_ranks else 0.0
```

指标解释：

- `Recall@K`：有答案的问题中，有多少能在前 K 条找到至少一个正确 chunk；
- `MRR@K`：第一个正确 chunk 排得越靠前越好；
- 无答案问题不参与这两个指标，它们用于确定拒答阈值。

## 4. 先跑 Dense 基线

新建 `scripts/evaluate.py` 的第一版：

```python
from pathlib import Path

from app.config import settings
from app.metrics import (
    first_relevant_rank,
    load_eval_cases,
    mrr_at_k,
    recall_at_k,
)
from app.retriever import VectorRetriever


def main() -> None:
    cases = load_eval_cases(Path("data/eval/retrieval.jsonl"))
    retriever = VectorRetriever(
        qdrant_path=str(settings.qdrant_path),
        collection_name=settings.collection_name,
        embedding_model=settings.embedding_model,
    )
    rankings = {
        case.case_id: retriever.search(case.query, top_k=5)
        for case in cases
    }

    for k in (1, 3, 5):
        print(
            f"dense Recall@{k}={recall_at_k(cases, rankings, k):.3f} "
            f"MRR@{k}={mrr_at_k(cases, rankings, k):.3f}"
        )

    print("\n失败案例:")
    for case in cases:
        if not case.has_answer:
            continue
        rank = first_relevant_rank(case, rankings[case.case_id])
        if rank is None or rank > 3:
            print(f"\n{case.case_id} kind={case.kind} rank={rank}")
            print(f"query: {case.query}")
            for index, hit in enumerate(rankings[case.case_id][:3], start=1):
                print(
                    f"  {index}. {hit.score:.4f} "
                    f"{hit.source} {' > '.join(hit.heading_path)}"
                )

    print("\n无答案问题的最高 Dense 分数:")
    for case in cases:
        if not case.has_answer:
            hits = rankings[case.case_id]
            top_score = hits[0].score if hits else 0.0
            print(f"{case.case_id} score={top_score:.4f} query={case.query}")


if __name__ == "__main__":
    main()
```

执行：

```bash
python -m scripts.evaluate | tee dense-eval.txt
```

不要从本文复制一个“理想分数”。模型版本、CPU 浮点实现、文档内容和切片参数都会影响结果。应该把本机输出保存下来，作为下一次修改的基线。

我看评测结果时按这个顺序：

1. 先看 `Recall@3`，正确内容有没有进候选集；
2. 再看 `MRR`，正确内容是否经常排在后面；
3. 按 `kind` 观察失败集中在哪类问题；
4. 最后看无答案问题的最高分分布。

## 5. 为什么 BM25 对技术知识库仍然重要

向量模型擅长理解：

```text
媒体资源不够
≈
DSP 通道耗尽
```

但关键词检索更擅长：

```text
E410
MEDIA_ALLOC
ServiceChange
transaction_id
```

技术文档里有大量无法靠“语义相似”替代的 token。解决办法不是在 Dense 和 BM25 中二选一，而是让两者分别召回，再融合排名。

安装依赖：

```bash
pip install "jieba>=0.42,<1" "rank-bm25>=0.2,<1"
pip freeze > requirements.lock.txt
```

并在 `requirements.txt` 追加：

```txt
jieba>=0.42,<1
rank-bm25>=0.2,<1
```

## 6. 实现 BM25 与 RRF 融合

RRF（Reciprocal Rank Fusion）只使用名次，不直接比较 Dense 分数和 BM25 分数：

```text
RRF(d) = Σ 1 / (k + rank_i(d))
```

这很适合两个分数量纲不同的检索器。

新建 `app/hybrid_retriever.py`：

```python
from __future__ import annotations

import json
from dataclasses import asdict
from pathlib import Path

import jieba
from rank_bm25 import BM25Okapi

from app.chunker import chunk_documents
from app.loader import load_directory
from app.models import Chunk, SearchHit
from app.retriever import VectorRetriever


def tokenize(text: str) -> list[str]:
    # 保留 E410、MEDIA_ALLOC 等技术 token，同时对中文进行分词。
    return [token.lower() for token in jieba.lcut(text) if token.strip()]


class BM25Retriever:
    def __init__(self, chunks: list[Chunk]) -> None:
        self.chunks = chunks
        self.corpus = [tokenize(chunk.text) for chunk in chunks]
        self.index = BM25Okapi(self.corpus)

    def search(self, query: str, top_k: int = 10) -> list[SearchHit]:
        scores = self.index.get_scores(tokenize(query))
        ranked_indices = sorted(
            range(len(self.chunks)),
            key=lambda index: float(scores[index]),
            reverse=True,
        )[:top_k]

        return [
            SearchHit(
                chunk_id=self.chunks[index].chunk_id,
                score=float(scores[index]),
                text=self.chunks[index].text,
                source=self.chunks[index].source,
                title=self.chunks[index].title,
                heading_path=self.chunks[index].heading_path,
            )
            for index in ranked_indices
            if float(scores[index]) > 0
        ]


class HybridRetriever:
    def __init__(
        self,
        vector_retriever: VectorRetriever,
        bm25_retriever: BM25Retriever,
        rrf_k: int = 60,
    ) -> None:
        self.vector = vector_retriever
        self.bm25 = bm25_retriever
        self.rrf_k = rrf_k

    def search(
        self,
        query: str,
        top_k: int = 5,
        candidate_k: int = 20,
    ) -> list[SearchHit]:
        dense_hits = self.vector.search(query, top_k=candidate_k)
        sparse_hits = self.bm25.search(query, top_k=candidate_k)

        fused_scores: dict[str, float] = {}
        hit_by_id: dict[str, SearchHit] = {}

        for ranking in (dense_hits, sparse_hits):
            for rank, hit in enumerate(ranking, start=1):
                hit_by_id[hit.chunk_id] = hit
                fused_scores[hit.chunk_id] = (
                    fused_scores.get(hit.chunk_id, 0.0)
                    + 1.0 / (self.rrf_k + rank)
                )

        ranked_ids = sorted(
            fused_scores,
            key=fused_scores.get,
            reverse=True,
        )[:top_k]

        return [
            SearchHit(
                chunk_id=chunk_id,
                score=fused_scores[chunk_id],
                text=hit_by_id[chunk_id].text,
                source=hit_by_id[chunk_id].source,
                title=hit_by_id[chunk_id].title,
                heading_path=hit_by_id[chunk_id].heading_path,
            )
            for chunk_id in ranked_ids
        ]


def build_bm25_from_knowledge(
    knowledge_dir: Path,
    max_chars: int,
    overlap_chars: int,
) -> BM25Retriever:
    documents = load_directory(knowledge_dir)
    chunks = chunk_documents(documents, max_chars, overlap_chars)
    return BM25Retriever(chunks)
```

这里特意让 BM25 和向量索引复用同一套 loader、chunker 和 `chunk_id`。如果两套检索器切片不一致，RRF 无法识别“它们命中了同一个 chunk”。

## 7. 同时比较 Dense、BM25 和 Hybrid

把 `scripts/evaluate.py` 替换为：

```python
from pathlib import Path

from app.config import settings
from app.hybrid_retriever import HybridRetriever, build_bm25_from_knowledge
from app.metrics import (
    first_relevant_rank,
    load_eval_cases,
    mrr_at_k,
    recall_at_k,
)
from app.retriever import VectorRetriever


def evaluate(name: str, cases, search):
    rankings = {
        case.case_id: search(case.query, top_k=5)
        for case in cases
    }
    for k in (1, 3, 5):
        print(
            f"{name:>7} Recall@{k}={recall_at_k(cases, rankings, k):.3f} "
            f"MRR@{k}={mrr_at_k(cases, rankings, k):.3f}"
        )

    failures = []
    for case in cases:
        if not case.has_answer:
            continue
        rank = first_relevant_rank(case, rankings[case.case_id])
        if rank is None or rank > 3:
            failures.append((case, rank, rankings[case.case_id][:3]))
    return rankings, failures


def main() -> None:
    cases = load_eval_cases(Path("data/eval/retrieval.jsonl"))
    vector = VectorRetriever(
        qdrant_path=str(settings.qdrant_path),
        collection_name=settings.collection_name,
        embedding_model=settings.embedding_model,
    )
    bm25 = build_bm25_from_knowledge(
        settings.knowledge_dir,
        settings.max_chars,
        settings.overlap_chars,
    )
    hybrid = HybridRetriever(vector, bm25)

    experiments = {
        "dense": vector.search,
        "bm25": bm25.search,
        "hybrid": hybrid.search,
    }
    all_results = {}
    for name, search in experiments.items():
        rankings, failures = evaluate(name, cases, search)
        all_results[name] = rankings
        print(f"{name:>7} failures@3={len(failures)}")

    print("\nHybrid 失败案例:")
    _, failures = evaluate("hybrid", cases, hybrid.search)
    for case, rank, hits in failures:
        print(f"\n{case.case_id} kind={case.kind} rank={rank}: {case.query}")
        for index, hit in enumerate(hits, start=1):
            print(
                f"  {index}. rrf={hit.score:.6f} "
                f"{hit.source} {' > '.join(hit.heading_path)}"
            )

    print("\n用于拒答分析的 Dense 最高分:")
    dense_rankings = all_results["dense"]
    for case in cases:
        if not case.has_answer:
            score = dense_rankings[case.case_id][0].score
            print(f"{case.case_id} score={score:.4f} {case.query}")


if __name__ == "__main__":
    main()
```

运行并保留结果：

```bash
python -m scripts.evaluate | tee hybrid-eval.txt
```

## 8. 如何读这次实验，而不是只挑最高分

建立一张自己的实验表：

| 实验 | chunk 大小 | overlap | candidate_k | Recall@3 | MRR@3 | 备注 |
|---|---:|---:|---:|---:|---:|---|
| dense-baseline | 700 | 100 | 20 | 填本机结果 | 填本机结果 | 基线 |
| bm25 | 700 | 100 | 20 | 填本机结果 | 填本机结果 | 观察错误码查询 |
| hybrid-rrf | 700 | 100 | 20 | 填本机结果 | 填本机结果 | RRF k=60 |

判断规则：

- Hybrid 的关键词问题改善、语义问题不退化，才值得采用；
- `Recall@5` 很高但 `MRR@3` 很低，说明召回够了，排序还需优化；
- 所有方案都错同一问题，优先检查文档和切片；
- BM25 错而 Dense 对的语义改写，不必强行让 BM25 独立变好；
- 不要在测试集上不断调到 100%，至少留一份独立验证集。

## 9. 无答案阈值怎么定

RRF 分数适合排序，不适合直接解释为“相关概率”。因此本项目用 Dense Top 1 分数做第一层门控：

```text
如果 dense_top1 < threshold：
    不进入生成，直接返回“知识库中没有足够依据”
否则：
    使用 hybrid Top K 作为上下文
```

确定 threshold 的方法：

1. 收集 answerable 问题的 Dense Top 1 分数；
2. 收集 no_answer 问题的 Dense Top 1 分数；
3. 从候选阈值中计算误拒绝和误放行；
4. 根据业务风险选择。

新增下面的分析函数：

```python
def threshold_report(cases, dense_rankings, thresholds):
    for threshold in thresholds:
        false_reject = 0
        false_accept = 0
        answerable = 0
        no_answer = 0

        for case in cases:
            hits = dense_rankings[case.case_id]
            score = hits[0].score if hits else 0.0
            accepted = score >= threshold
            if case.has_answer:
                answerable += 1
                false_reject += int(not accepted)
            else:
                no_answer += 1
                false_accept += int(accepted)

        print(
            f"threshold={threshold:.2f} "
            f"false_reject={false_reject}/{answerable} "
            f"false_accept={false_accept}/{no_answer}"
        )
```

调用：

```python
threshold_report(
    cases,
    dense_rankings,
    thresholds=[0.40, 0.45, 0.50, 0.55, 0.60, 0.65, 0.70],
)
```

测试用例生成属于“错误答案成本较高”的场景。我会偏向降低误放行，即宁可让少量边界问题进入人工确认，也不让模型依据无关文档生成看似完整的用例。

注意：三条无答案问题绝对不足以确定生产阈值。这里是把方法跑通，真实上线前应扩充无答案集，并按模块分别观察分布。

## 10. 用失败案例反推该改哪一层

### 情况 A：正确章节根本没有进入 Top 20

处理顺序：

1. 文档是否真的包含答案；
2. 标题和正文是否在同一个 chunk；
3. query 是否需要展开缩写；
4. embedding 模型是否适合语种；
5. 才考虑增大 chunk 或更换模型。

### 情况 B：Dense 第 8，BM25 第 1

这是混合检索的理想场景。检查技术 token 的分词是否正确，并保留 BM25。

### 情况 C：正确内容进了 Top 5，但第一名是相似的旧版本

这不是简单的相似度问题。应加入：

- `version` 元数据过滤；
- 文档有效状态；
- 最新版本加权；
- 冲突文档治理。

### 情况 D：无答案问题也有 0.8 的高分

检查文档是否存在大段通用措辞，例如“设备支持……功能”。高分不一定表示答案存在。可以增加：

- 更真实的 no_answer 集；
- Cross Encoder reranker；
- 让模型对“问题是否被上下文直接支持”做二次判定；
- 最终答案必须逐条引用证据。

## 11. 本篇验收清单

执行以下命令：

```bash
python -m scripts.build_index
python -m scripts.evaluate
```

确认：

- 评测集能被逐行解析；
- 三种检索器都输出 Recall@K 和 MRR@K；
- 失败案例能打印 query、分数、来源和章节；
- 无答案问题单独统计；
- Dense 与 BM25 使用相同 chunk ID；
- 参数和输出被保存到实验记录，而不是只存在终端滚屏里。

完成这些后，下一步才是把 Top K 交给大模型。下一篇会实现带引用、可拒答、可测试的生成 API，并专门处理“知识库内容试图修改系统指令”的提示注入问题。

## 参考资料

- [BM25 原始论文：The Probabilistic Relevance Framework](https://www.staff.city.ac.uk/~sbrp622/papers/foundations_bm25_review.pdf)
- [Reciprocal Rank Fusion 论文](https://plg.uwaterloo.ca/~gvcormac/cormacksigir09-rrf.pdf)
- [rank-bm25](https://github.com/dorianbrown/rank_bm25)
