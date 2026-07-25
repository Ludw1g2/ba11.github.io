---
title: Dify 开发实战（二）—— 用 Knowledge API 自动建库、索引与检索验收
date: 2026-07-22 10:00:00
categories:
  - Agent开发
  - RAG与Dify
tags:
  - Dify
  - Knowledge API
  - 知识库
  - RAG
  - Python
description: 使用当前 Dify Knowledge API 创建知识库、按文本上传 Markdown、轮询异步索引、执行检索测试，并处理重复运行、超时与接口版本差异。
cover: /img/covers/articles/dify-02-knowledge-api-automation.png
top_img: /img/covers/articles/dify-02-knowledge-api-automation.png
---

> **系列导航：** [本地知识库](/2026/07/18/Agent开发/RAG与Dify/rag-01-local-knowledge-base/) → [混合检索与评测](/2026/07/19/Agent开发/RAG与Dify/rag-02-hybrid-retrieval-evaluation/) → [引用、拒答与防注入](/2026/07/20/Agent开发/RAG与Dify/rag-03-citation-api-guardrails/) → [Dify 自托管](/2026/07/21/Agent开发/RAG与Dify/dify-01-self-hosted-deployment/) → Knowledge API 自动化（本文） → [测试用例 Workflow](/2026/07/23/Agent开发/RAG与Dify/dify-03-testcase-workflow/)

## 为什么知识库导入要写成脚本

手工上传三份文档很快，但一旦进入真实项目，会立刻遇到：

- 测试、预发布、生产需要相同知识库；
- 文档每天更新；
- 索引是异步任务，上传成功不等于可检索；
- 重复执行可能创建同名知识库和重复文档；
- 失败后需要知道是哪一批、哪个阶段、什么错误。

因此我把知识库初始化做成可重复执行的脚本。本篇沿用前三篇的三份脱敏文档：

```text
data/knowledge/
├── error-codes.md
├── h248-test-rules.md
└── log-dictionary.md
```

## 1. 先区分两类 API Key

Dify 官方 API 文档区分：

- **App API Key**：作用于某一个已发布应用；
- **Knowledge API Key**：用于知识库管理，权限范围通常更广。

本篇使用 Knowledge API Key。它必须只保存在服务端环境变量中，不能放到网页 JavaScript、博客示例真实值或 Git 仓库。

在 Dify 知识库/API 页面创建 Key。具体菜单名称可能随版本变化，以当前控制台的 API 入口为准。

新建 `.env.dify`：

```dotenv
DIFY_API_BASE=http://127.0.0.1/v1
DIFY_KNOWLEDGE_API_KEY=dataset-your-demo-key
DIFY_DATASET_NAME=voice-gateway-rag-demo
DIFY_STATE_FILE=.dify-knowledge-state.json
```

自托管默认通常通过同源 Nginx 暴露 `/v1`。如果外部反向代理使用了其他域名，以 Dify 控制台生成的 API 示例为准。

加入 `.gitignore`：

```gitignore
.env.dify
.dify-knowledge-state.json
```

安装依赖：

```bash
pip install "httpx>=0.27,<1" "python-dotenv>=1.0,<2"
pip freeze > requirements.lock.txt
```

## 2. 当前接口路径

本文按当前官方 OpenAPI 使用：

| 动作 | 方法与路径 |
|---|---|
| 创建空知识库 | `POST /datasets` |
| 列出知识库 | `GET /datasets` |
| 通过文本创建文档 | `POST /datasets/{dataset_id}/document/create-by-text` |
| 查询索引进度 | `GET /datasets/{dataset_id}/documents/{batch}/indexing-status` |
| 测试检索 | `POST /datasets/{dataset_id}/retrieve` |

旧文章里经常出现 `create_by_text`。当前官方路径是 `create-by-text`。遇到 404 时，首先核对自己部署版本的 API 文档，不要在连字符和下划线之间反复猜。

## 3. 设计状态文件，避免每次都重复创建

脚本会保存：

```json
{
  "dataset_id": "知识库 UUID",
  "documents": {
    "error-codes.md": {
      "document_id": "文档 UUID",
      "sha256": "内容摘要"
    }
  }
}
```

规则：

- 同名知识库已存在就复用；
- 文件内容 hash 未变化就跳过；
- 内容变化时本篇先报告并停止，避免悄悄制造重复版本；
- 生产实现可继续调用更新文档 API。

“停止并要求显式更新”比重复上传安全，也更容易在作品演示时解释。

## 4. 实现 Dify API 客户端

新建 `scripts/dify_sync_knowledge.py`：

```python
from __future__ import annotations

import argparse
import hashlib
import json
import os
import time
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv


class DifyApiError(RuntimeError):
    pass


class DifyClient:
    def __init__(self, base_url: str, api_key: str, timeout: float = 60.0):
        self.base_url = base_url.rstrip("/")
        self.client = httpx.Client(
            base_url=self.base_url,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            timeout=timeout,
        )

    def request(self, method: str, path: str, **kwargs) -> dict[str, Any]:
        response = self.client.request(method, path, **kwargs)
        if response.is_error:
            request_id = response.headers.get("x-request-id", "unknown")
            raise DifyApiError(
                f"{method} {path} -> {response.status_code}, "
                f"request_id={request_id}, body={response.text[:1000]}"
            )
        return response.json()

    def list_datasets(self, page: int = 1, limit: int = 100) -> dict[str, Any]:
        return self.request(
            "GET",
            "/datasets",
            params={"page": page, "limit": limit},
        )

    def create_dataset(self, name: str) -> dict[str, Any]:
        return self.request(
            "POST",
            "/datasets",
            json={
                "name": name,
                "description": "脱敏的语音网关协议、错误码和日志规范",
                "indexing_technique": "high_quality",
                "permission": "only_me",
                "provider": "vendor",
            },
        )

    def create_document_by_text(
        self,
        dataset_id: str,
        name: str,
        text: str,
    ) -> dict[str, Any]:
        return self.request(
            "POST",
            f"/datasets/{dataset_id}/document/create-by-text",
            json={
                "name": name,
                "text": text,
                "indexing_technique": "high_quality",
                "doc_form": "text_model",
                "doc_language": "Chinese",
                "process_rule": {
                    "mode": "custom",
                    "rules": {
                        "pre_processing_rules": [
                            {"id": "remove_extra_spaces", "enabled": True},
                            {"id": "remove_urls_emails", "enabled": False},
                        ],
                        "segmentation": {
                            "separator": "\n\n",
                            "max_tokens": 500,
                            "chunk_overlap": 50,
                        },
                    },
                },
            },
        )

    def get_indexing_status(
        self,
        dataset_id: str,
        batch: str,
    ) -> dict[str, Any]:
        return self.request(
            "GET",
            f"/datasets/{dataset_id}/documents/{batch}/indexing-status",
        )

    def retrieve(
        self,
        dataset_id: str,
        query: str,
        top_k: int = 5,
    ) -> dict[str, Any]:
        return self.request(
            "POST",
            f"/datasets/{dataset_id}/retrieve",
            json={
                "query": query,
                "retrieval_model": {
                    "search_method": "hybrid_search",
                    "reranking_enable": False,
                    "top_k": top_k,
                    "score_threshold_enabled": False,
                },
            },
        )


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def load_state(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {"documents": {}}
    return json.loads(path.read_text(encoding="utf-8"))


def save_state(path: Path, state: dict[str, Any]) -> None:
    temporary = path.with_suffix(path.suffix + ".tmp")
    temporary.write_text(
        json.dumps(state, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    temporary.replace(path)


def find_dataset(client: DifyClient, name: str) -> dict[str, Any] | None:
    page = 1
    while True:
        result = client.list_datasets(page=page)
        for dataset in result.get("data", []):
            if dataset.get("name") == name:
                return dataset
        if not result.get("has_more"):
            return None
        page += 1


def ensure_dataset(
    client: DifyClient,
    state: dict[str, Any],
    name: str,
) -> str:
    if state.get("dataset_id"):
        return str(state["dataset_id"])

    dataset = find_dataset(client, name)
    if dataset is None:
        dataset = client.create_dataset(name)
        print(f"created dataset: {dataset['id']}")
    else:
        print(f"reused dataset: {dataset['id']}")

    state["dataset_id"] = dataset["id"]
    return str(dataset["id"])


def wait_for_indexing(
    client: DifyClient,
    dataset_id: str,
    batch: str,
    timeout_seconds: int = 600,
    interval_seconds: int = 3,
) -> list[dict[str, Any]]:
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        result = client.get_indexing_status(dataset_id, batch)
        items = result.get("data", [])
        statuses = [str(item.get("indexing_status")) for item in items]
        progress = [
            f"{item.get('completed_segments', 0)}/{item.get('total_segments', '?')}"
            for item in items
        ]
        print(f"batch={batch} status={statuses} segments={progress}")

        if items and all(status == "completed" for status in statuses):
            return items
        failed = [
            item for item in items
            if item.get("indexing_status") == "error"
        ]
        if failed:
            raise DifyApiError(
                "indexing failed: "
                + json.dumps(failed, ensure_ascii=False)
            )
        time.sleep(interval_seconds)

    raise TimeoutError(f"indexing timeout after {timeout_seconds}s: {batch}")


def sync_documents(
    client: DifyClient,
    dataset_id: str,
    knowledge_dir: Path,
    state: dict[str, Any],
    state_path: Path,
) -> None:
    document_state = state.setdefault("documents", {})

    for path in sorted(knowledge_dir.glob("*.md")):
        text = path.read_text(encoding="utf-8")
        digest = sha256_text(text)
        previous = document_state.get(path.name)

        if previous and previous.get("sha256") == digest:
            print(f"unchanged, skipped: {path.name}")
            continue
        if previous:
            raise RuntimeError(
                f"{path.name} 内容已变化。为避免重复文档，本脚本停止。"
                "请调用更新文档 API，或在确认后删除对应状态再重建测试库。"
            )

        result = client.create_document_by_text(
            dataset_id=dataset_id,
            name=path.name,
            text=text,
        )
        document_id = result["document"]["id"]
        batch = result["batch"]
        print(f"uploaded: {path.name} document={document_id} batch={batch}")

        wait_for_indexing(client, dataset_id, batch)
        document_state[path.name] = {
            "document_id": document_id,
            "sha256": digest,
            "batch": batch,
        }
        save_state(state_path, state)


def print_retrieval(result: dict[str, Any]) -> None:
    records = result.get("records", [])
    for index, record in enumerate(records, start=1):
        segment = record.get("segment", {})
        document = segment.get("document", {}) or {}
        print(f"\n[{index}] score={record.get('score')}")
        print(f"document={document.get('name', segment.get('document_id'))}")
        print(f"position={segment.get('position')}")
        print(str(segment.get("content", ""))[:1000])


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--knowledge-dir", default="data/knowledge")
    parser.add_argument(
        "--query",
        default="DSP 通道耗尽后 Add 命令应该返回什么错误码？",
    )
    args = parser.parse_args()

    load_dotenv(".env.dify")
    base_url = os.environ["DIFY_API_BASE"]
    api_key = os.environ["DIFY_KNOWLEDGE_API_KEY"]
    dataset_name = os.environ.get(
        "DIFY_DATASET_NAME",
        "voice-gateway-rag-demo",
    )
    state_path = Path(
        os.environ.get(
            "DIFY_STATE_FILE",
            ".dify-knowledge-state.json",
        )
    )

    client = DifyClient(base_url, api_key)
    state = load_state(state_path)
    dataset_id = ensure_dataset(client, state, dataset_name)
    save_state(state_path, state)

    sync_documents(
        client,
        dataset_id,
        Path(args.knowledge_dir),
        state,
        state_path,
    )

    result = client.retrieve(dataset_id, args.query, top_k=5)
    print_retrieval(result)


if __name__ == "__main__":
    main()
```

## 5. 第一次执行

```bash
source .venv/bin/activate
python -m scripts.dify_sync_knowledge
```

过程应该依次出现：

```text
created dataset: ...
uploaded: error-codes.md document=... batch=...
batch=... status=['indexing'] segments=['.../...']
batch=... status=['completed'] segments=['.../...']
...
[1] score=...
document=...
```

不要把 `POST create-by-text` 返回 200 当作完成。官方接口明确说明索引异步执行，必须用返回的 `batch` 查询状态，直到每个文档为 `completed` 或 `error`。

## 6. 第二次执行验证幂等性

```bash
python -m scripts.dify_sync_knowledge
```

预期三份文件都显示：

```text
unchanged, skipped: ...
```

Dify 控制台中也不应新增同名知识库或重复文档。

如果删除了状态文件，脚本仍能复用同名知识库，但无法知道其中哪些文档由本脚本创建。因此不要把本地 state 当缓存随意删除。更完整的生产方案应：

- 使用业务文档 ID 写入 Dify 元数据；
- 调用 List Documents 核对远端；
- 文档变化时调用更新接口；
- 远端缺失时重新创建；
- 记录同步批次和源系统版本。

## 7. 单独测试检索

```bash
python -m scripts.dify_sync_knowledge \
  --query "MEDIA_ALLOC 日志必须包含哪些字段？"
```

验收点：

- Top 结果来自 `log-dictionary.md`；
- 内容包含 `context_id`、`termination_id`、`resource`；
- 输出有 score、文档名和 chunk position；
- 不是只在 Dify 界面凭肉眼看一次。

再测无答案问题：

```bash
python -m scripts.dify_sync_knowledge \
  --query "设备有几个千兆以太网口？"
```

Dify 仍可能返回相对最相似的 chunk。把输出加入上一篇的 no-answer 评测，才能决定 `score_threshold`。

## 8. 加入阈值和 Rerank

在小数据集上先关闭 rerank，确认基本召回正确。之后再改检索配置：

```python
"retrieval_model": {
    "search_method": "hybrid_search",
    "reranking_enable": True,
    "reranking_model": {
        "reranking_provider_name": "<控制台中的 provider 标识>",
        "reranking_model_name": "<实际 rerank 模型名>"
    },
    "top_k": 5,
    "score_threshold_enabled": True,
    "score_threshold": 0.5
}
```

Provider 标识不能凭文章猜，应该使用当前工作区已配置的模型值。阈值也必须来自自己的评测集。

对比实验至少记录：

| 配置 | Recall@3 | MRR@3 | 无答案误放行 | 平均耗时 |
|---|---:|---:|---:|---:|
| semantic | 填实测 | 填实测 | 填实测 | 填实测 |
| hybrid | 填实测 | 填实测 | 填实测 | 填实测 |
| hybrid + rerank | 填实测 | 填实测 | 填实测 | 填实测 |

Rerank 不是默认越多越好。它会增加模型调用、延迟和部署依赖。

## 9. 接口错误排查

### 401 Unauthorized

检查：

- 使用的是 Knowledge API Key，而不是某个 App Key；
- Header 是 `Authorization: Bearer <key>`；
- Key 没有多余引号或换行；
- Base URL 指向创建该 Key 的同一个 Dify 实例。

日志中不能打印完整 Header。本文错误处理只打印 request ID 和响应体。

### 404 Not Found

依次检查：

1. Base URL 是否漏了 `/v1`；
2. 当前版本接口是 `create-by-text` 还是旧路径；
3. `dataset_id` 是否来自同一实例；
4. 外层代理是否转发 `/v1`。

### 400：Embedding model not configured

先在 Model Provider 配置可用的 Text Embedding 模型，并设置工作区默认模型。高质量索引依赖 embedding；只有对话模型不够。

### 索引一直 waiting/indexing

查看 Dify 的 API、Worker、向量库和模型调用日志。脚本设置 10 分钟超时是为了让 CI 最终失败，而不是无限挂起。

### `records` 为空

检查：

- 文档索引状态是否 completed；
- 文档是否启用；
- score threshold 是否过高；
- query 是否超过官方长度限制；
- embedding 模型是否在建库后被替换；
- 知识库权限和 API Key 是否匹配。

## 10. 本篇验收清单

- Knowledge API Key 未提交；
- 脚本能创建或复用同名知识库；
- 三份文档逐个轮询到 completed；
- 状态文件使用内容 hash 防重复；
- 第二次执行不会新增文档；
- E410 和 MEDIA_ALLOC 查询能返回正确来源；
- 无答案查询已记录；
- 400、401、404 和索引超时都有明确诊断路径。

下一篇将直接使用这个知识库编排一个完整 Workflow：输入脱敏需求，检索规则，生成结构化测试用例，Code 节点校验字段，失败时修复一次，最后通过 `/workflows/run` 做自动回归。

## 参考资料

- [Dify：Create an Empty Knowledge Base](https://docs.dify.ai/en/api-reference/knowledge-bases/create-an-empty-knowledge-base)
- [Dify：Create Document by Text](https://docs.dify.ai/en/api-reference/documents/create-document-by-text)
- [Dify：Get Document Indexing Status](https://docs.dify.ai/en/api-reference/documents/get-document-indexing-status)
- [Dify：Retrieve Chunks / Test Retrieval](https://docs.dify.ai/en/api-reference/knowledge-bases/retrieve-chunks-from-a-knowledge-base-test-retrieval)
