---
title: RAG 开发实战（一）—— 从 Markdown 文档到可检索的本地知识库
date: 2026-07-18 10:00:00
categories:
  - Agent开发
  - RAG与Dify
tags:
  - RAG
  - 向量检索
  - Qdrant
  - Embedding
  - Python
description: 从一个脱敏的嵌入式测试知识库出发，完整实现文档加载、标题感知切片、中文向量化、Qdrant 入库、检索与结果验收。
cover: /img/covers/articles/rag-01-local-knowledge-base.png
top_img: /img/covers/articles/rag-01-local-knowledge-base.png
---

> **系列导航：** 本地知识库（本文） → [混合检索与评测](/2026/07/19/Agent开发/RAG与Dify/rag-02-hybrid-retrieval-evaluation/) → [引用、拒答与防注入](/2026/07/20/Agent开发/RAG与Dify/rag-03-citation-api-guardrails/) → [Dify 自托管](/2026/07/21/Agent开发/RAG与Dify/dify-01-self-hosted-deployment/) → [Knowledge API 自动化](/2026/07/22/Agent开发/RAG与Dify/dify-02-knowledge-api-automation/) → [测试用例 Workflow](/2026/07/23/Agent开发/RAG与Dify/dify-03-testcase-workflow/)

## 写在前面：这套案例从哪里来

我在实际项目里做过基于 Dify 的测试用例生成工作流，也把协议说明、测试规范和历史用例接入过知识检索。真实项目包含内部设备型号、版本号、缺陷单和网络地址，这些内容不能直接公开。

所以这个系列采用了一个**脱敏但可以完整复现**的版本：

- 业务仍然是嵌入式语音网关测试；
- 文档类型仍然包含协议规则、错误码和测试规范；
- RAG 的数据流、切片方法、检索评测和 Dify 工作流与实际做法一致；
- 产品名、接口地址、账号、日志和业务数据全部换成了本地演示数据；
- 文中的“应该看到”是验收标准，不是虚构的生产结果。每一项指标都给出脚本，由读者在自己的机器上跑出来。

本篇先不接大模型。我们只完成 RAG 最重要、也最容易被忽略的一半：**把文档变成可以验证的检索系统**。

## 本篇完成后能得到什么

最终目录如下：

```text
rag-lab/
├── app/
│   ├── __init__.py
│   ├── chunker.py
│   ├── config.py
│   ├── loader.py
│   ├── models.py
│   └── retriever.py
├── data/
│   ├── knowledge/
│   │   ├── error-codes.md
│   │   ├── h248-test-rules.md
│   │   └── log-dictionary.md
│   └── qdrant/
├── scripts/
│   ├── build_index.py
│   └── search.py
└── requirements.txt
```

数据流是：

```text
Markdown
   │
   ├── 解析 front matter
   ├── 按标题建立章节路径
   └── 按段落切片并保留重叠
           │
           ▼
 BAAI/bge-small-zh-v1.5
           │
           ▼
 Qdrant 本地持久化目录
           │
           ▼
 query_points → Top K 文本、分数和来源
```

为了让第一次复现尽量简单，这里使用 Qdrant 的本地持久化模式，不要求先启动 Docker。后续迁移成服务端 Qdrant 时，文档 ID、元数据和检索代码都可以继续使用。

## 1. 准备环境

我使用 Python 3.11。3.10 及以上通常也可以，但建议先固定一个项目解释器：

```bash
mkdir -p rag-lab
cd rag-lab

python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
```

新建 `requirements.txt`：

```txt
numpy>=2.0,<3
pydantic>=2.7,<3
pydantic-settings>=2.2,<3
python-frontmatter>=1.1,<2
qdrant-client>=1.13,<2
sentence-transformers>=3.4,<6
```

安装依赖并保存实际版本：

```bash
pip install -r requirements.txt
pip freeze > requirements.lock.txt
```

这里同时保留两个文件：

- `requirements.txt` 表达兼容范围；
- `requirements.lock.txt` 记录这次实际跑通的版本。

如果几个月后复现失败，优先使用 lock 文件，而不是猜测哪个包升级后破坏了接口。

## 2. 建立一组可验证的脱敏知识文档

先创建目录：

```bash
mkdir -p app scripts data/knowledge data/qdrant
touch app/__init__.py
```

### 2.1 协议测试规则

新建 `data/knowledge/h248-test-rules.md`：

```markdown
---
title: H.248 媒体网关测试规则
document_type: test_rule
product: voice-gateway-demo
version: "1.0"
---

# H.248 媒体网关测试规则

## ServiceChange 注册

媒体网关启动后应向媒体网关控制器发送 ServiceChange。
方法字段为 Restart 时，原因字段必须说明重启原因。
控制器返回成功响应后，网关才进入已注册状态。

### 验证点

1. 抓包中存在 ServiceChange 请求和对应事务响应。
2. 响应事务 ID 与请求一致。
3. 注册成功后才能创建 Termination。

## Add 命令

Add 用于把 Termination 加入 Context。创建新会话时 Context ID 使用空上下文，
由控制器在响应中分配正式 Context ID。

### 资源不足

当媒体资源不足时，网关不得返回表面成功的 Add 响应。
响应应包含明确错误码，日志中应记录资源类型、剩余数量和事务 ID。

## Subtract 命令

Subtract 用于从 Context 中移除 Termination。最后一个 Termination 被移除后，
网关应释放 Context 关联的媒体资源，重复释放不得导致进程崩溃。
```

### 2.2 错误码字典

新建 `data/knowledge/error-codes.md`：

```markdown
---
title: 演示网关错误码
document_type: error_dictionary
product: voice-gateway-demo
version: "1.0"
---

# 演示网关错误码

## E410：资源不足

触发条件：创建媒体会话时，可用 DSP 通道数量为零。

期望行为：

- Add 事务返回失败；
- 返回错误码 E410；
- 不创建新的 Context；
- 日志记录 `resource=dsp_channel` 与原始事务 ID。

## E422：参数不合法

触发条件：命令缺少必填描述符，或描述符值超出允许范围。

期望行为：

- 当前事务返回失败；
- 已存在的 Context 不受影响；
- 日志不得输出鉴权信息或完整用户号码。

## E503：控制器暂不可用

触发条件：网关连续三次无法连接控制器。

期望行为：进入退避重试，第一次等待 1 秒，之后按 2、4、8 秒增长，
最大等待时间为 30 秒。恢复连接后重新发起 ServiceChange。
```

### 2.3 日志字段字典

新建 `data/knowledge/log-dictionary.md`：

```markdown
---
title: 演示网关日志字段字典
document_type: log_dictionary
product: voice-gateway-demo
version: "1.0"
---

# 演示网关日志字段字典

## H248_TX

表示发送 H.248 消息。必须包含：

- `transaction_id`：事务 ID；
- `command`：ServiceChange、Add、Modify 或 Subtract；
- `peer`：对端逻辑名称，不能记录鉴权令牌。

## MEDIA_ALLOC

表示媒体资源分配结果。必须包含：

- `context_id`；
- `termination_id`；
- `resource`；
- `result`；
- `error_code`，成功时允许为空。

## SECURITY

日志可以记录脱敏后的主叫号码，例如 `138****1234`。
禁止记录完整号码、访问令牌、密码和私钥。
```

为什么先手工准备三份小文档，而不是一上来导入几千页 PDF？

因为小数据集可以构造确定的问题。比如“DSP 通道耗尽时 Add 命令如何处理”，正确答案必须来自 `E410` 和 `Add/资源不足` 两个章节。如果这个最小集合都检索不准，扩大数据量只会让问题更难定位。

## 3. 定义统一的数据模型

新建 `app/models.py`：

```python
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass(slots=True)
class SourceDocument:
    source_path: Path
    title: str
    text: str
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class Chunk:
    chunk_id: str
    text: str
    source: str
    title: str
    heading_path: list[str]
    metadata: dict[str, Any]

    def payload(self) -> dict[str, Any]:
        return {
            "chunk_id": self.chunk_id,
            "text": self.text,
            "source": self.source,
            "title": self.title,
            "heading_path": self.heading_path,
            **self.metadata,
        }


@dataclass(slots=True)
class SearchHit:
    chunk_id: str
    score: float
    text: str
    source: str
    title: str
    heading_path: list[str]
```

这里没有只保存 `text` 和 `vector`。我在项目里踩过的一个坑是：检索能返回内容，但无法回答“这段话来自哪份文档、哪个章节、什么版本”。一旦进入测试评审，缺少来源的答案几乎不可用。

因此从第一天开始就保留：

- `source`：相对路径；
- `title`：文档标题；
- `heading_path`：章节路径；
- `document_type`、`product`、`version`：来自 front matter 的业务元数据；
- `chunk_id`：由内容和来源稳定生成。

## 4. 加载 Markdown，而不是粗暴删除所有格式

新建 `app/loader.py`：

```python
from __future__ import annotations

from pathlib import Path

import frontmatter

from app.models import SourceDocument


def load_markdown(path: Path, root: Path) -> SourceDocument:
    post = frontmatter.load(path)
    metadata = dict(post.metadata)
    title = str(metadata.pop("title", path.stem))

    return SourceDocument(
        source_path=path.relative_to(root),
        title=title,
        text=post.content.strip(),
        metadata=metadata,
    )


def load_directory(root: Path) -> list[SourceDocument]:
    if not root.exists():
        raise FileNotFoundError(f"知识目录不存在: {root}")

    documents = [
        load_markdown(path, root)
        for path in sorted(root.rglob("*.md"))
        if path.is_file()
    ]
    if not documents:
        raise RuntimeError(f"知识目录中没有 Markdown: {root}")
    return documents
```

两个细节：

1. front matter 不应该进入正文向量，否则用户问“version 是多少”可能命中一堆 YAML；
2. 元数据也不能丢，它适合过滤和结果展示。

## 5. 实现“标题感知”的切片

### 5.1 为什么不直接每 500 字切一刀

固定字符切片的问题是，它可能把下面两句话分开：

```text
当媒体资源不足时，Add 必须失败。
返回错误码 E410，不得创建 Context。
```

如果第一句落在 chunk A，第二句落在 chunk B，用户问“资源不足返回什么错误码”，两个 chunk 单独看都不完整。

我的处理是：

1. 先按 Markdown 标题分章节；
2. 每个 chunk 都带上完整标题路径；
3. 章节过长时再按段落合并；
4. 相邻 chunk 保留一小段重叠；
5. 不把代码块从中间切断。

新建 `app/chunker.py`：

```python
from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass

from app.models import Chunk, SourceDocument

HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*$")


@dataclass(slots=True)
class Section:
    heading_path: list[str]
    body: str


def split_sections(text: str, document_title: str) -> list[Section]:
    heading_stack: list[str] = [document_title]
    body_lines: list[str] = []
    sections: list[Section] = []
    in_fence = False

    def flush() -> None:
        body = "\n".join(body_lines).strip()
        if body:
            sections.append(Section(heading_stack.copy(), body))
        body_lines.clear()

    for line in text.splitlines():
        if line.lstrip().startswith("```"):
            in_fence = not in_fence

        match = None if in_fence else HEADING_RE.match(line)
        if not match:
            body_lines.append(line)
            continue

        flush()
        level = len(match.group(1))
        heading = match.group(2).strip()

        # 第一级是文档标题；新的 H2 会替换旧的 H2/H3，而不是无限追加。
        keep = max(1, level - 1)
        heading_stack = heading_stack[:keep]
        heading_stack.append(heading)

    flush()
    return sections


def split_paragraphs(text: str) -> list[str]:
    paragraphs: list[str] = []
    current: list[str] = []
    in_fence = False

    for line in text.splitlines():
        if line.lstrip().startswith("```"):
            in_fence = not in_fence
        if not in_fence and not line.strip():
            paragraph = "\n".join(current).strip()
            if paragraph:
                paragraphs.append(paragraph)
            current.clear()
        else:
            current.append(line)

    tail = "\n".join(current).strip()
    if tail:
        paragraphs.append(tail)
    return paragraphs


def tail_overlap(text: str, overlap_chars: int) -> str:
    if overlap_chars <= 0 or len(text) <= overlap_chars:
        return text
    return text[-overlap_chars:]


def stable_chunk_id(source: str, heading_path: list[str], index: int, text: str) -> str:
    raw = "\x1f".join([source, *heading_path, str(index), text])
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:24]


def chunk_document(
    document: SourceDocument,
    max_chars: int = 700,
    overlap_chars: int = 100,
) -> list[Chunk]:
    chunks: list[Chunk] = []
    section_index = 0

    for section in split_sections(document.text, document.title):
        prefix = " > ".join(section.heading_path)
        buffer = ""

        for paragraph in split_paragraphs(section.body):
            candidate = f"{buffer}\n\n{paragraph}".strip()
            if buffer and len(candidate) > max_chars:
                chunk_text = f"章节：{prefix}\n\n{buffer}".strip()
                source = document.source_path.as_posix()
                chunks.append(
                    Chunk(
                        chunk_id=stable_chunk_id(
                            source, section.heading_path, section_index, chunk_text
                        ),
                        text=chunk_text,
                        source=source,
                        title=document.title,
                        heading_path=section.heading_path,
                        metadata=document.metadata.copy(),
                    )
                )
                section_index += 1
                buffer = f"{tail_overlap(buffer, overlap_chars)}\n\n{paragraph}".strip()
            else:
                buffer = candidate

        if buffer:
            chunk_text = f"章节：{prefix}\n\n{buffer}".strip()
            source = document.source_path.as_posix()
            chunks.append(
                Chunk(
                    chunk_id=stable_chunk_id(
                        source, section.heading_path, section_index, chunk_text
                    ),
                    text=chunk_text,
                    source=source,
                    title=document.title,
                    heading_path=section.heading_path,
                    metadata=document.metadata.copy(),
                )
            )
            section_index += 1

    return chunks


def chunk_documents(
    documents: list[SourceDocument],
    max_chars: int = 700,
    overlap_chars: int = 100,
) -> list[Chunk]:
    return [
        chunk
        for document in documents
        for chunk in chunk_document(document, max_chars, overlap_chars)
    ]
```

这不是“最先进的切片算法”，但它有三个工程优势：

- 行为可解释；
- 同一份文档重复构建时 ID 稳定；
- 评测出错后能定位到具体章节。

## 6. 向量化并写入 Qdrant

新建 `app/config.py`：

```python
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    knowledge_dir: Path = Path("data/knowledge")
    qdrant_path: Path = Path("data/qdrant")
    collection_name: str = "voice_gateway_demo"
    embedding_model: str = "BAAI/bge-small-zh-v1.5"
    batch_size: int = 32
    max_chars: int = 700
    overlap_chars: int = 100


settings = Settings()
```

新建 `app/retriever.py`：

```python
from __future__ import annotations

from qdrant_client import QdrantClient, models
from sentence_transformers import SentenceTransformer

from app.models import Chunk, SearchHit

QUERY_INSTRUCTION = "为这个句子生成表示以用于检索相关文章："


class VectorRetriever:
    def __init__(
        self,
        qdrant_path: str,
        collection_name: str,
        embedding_model: str,
    ) -> None:
        self.collection_name = collection_name
        self.client = QdrantClient(path=qdrant_path)
        self.encoder = SentenceTransformer(embedding_model)

    @property
    def vector_size(self) -> int:
        return self.encoder.get_sentence_embedding_dimension()

    def recreate_collection(self) -> None:
        if self.client.collection_exists(self.collection_name):
            self.client.delete_collection(self.collection_name)
        self.client.create_collection(
            collection_name=self.collection_name,
            vectors_config=models.VectorParams(
                size=self.vector_size,
                distance=models.Distance.COSINE,
            ),
        )

    def index(self, chunks: list[Chunk], batch_size: int = 32) -> None:
        texts = [chunk.text for chunk in chunks]
        vectors = self.encoder.encode(
            texts,
            batch_size=batch_size,
            normalize_embeddings=True,
            show_progress_bar=True,
        )

        points = [
            models.PointStruct(
                # Qdrant 接受 UUID 或无符号整数。这里把 SHA256 前 16 位转成整数。
                id=int(chunk.chunk_id[:16], 16),
                vector=vector.tolist(),
                payload=chunk.payload(),
            )
            for chunk, vector in zip(chunks, vectors, strict=True)
        ]

        self.client.upsert(
            collection_name=self.collection_name,
            points=points,
            wait=True,
        )

    def search(self, query: str, top_k: int = 5) -> list[SearchHit]:
        query_vector = self.encoder.encode(
            [QUERY_INSTRUCTION + query],
            normalize_embeddings=True,
        )[0]
        result = self.client.query_points(
            collection_name=self.collection_name,
            query=query_vector.tolist(),
            limit=top_k,
            with_payload=True,
        )

        hits: list[SearchHit] = []
        for point in result.points:
            payload = point.payload or {}
            hits.append(
                SearchHit(
                    chunk_id=str(payload.get("chunk_id", point.id)),
                    score=float(point.score),
                    text=str(payload.get("text", "")),
                    source=str(payload.get("source", "unknown")),
                    title=str(payload.get("title", "unknown")),
                    heading_path=list(payload.get("heading_path", [])),
                )
            )
        return hits
```

为什么入库文档不加 query instruction，而查询加？

`bge-small-zh-v1.5` 属于检索向量模型。查询侧增加检索指令能让模型更明确地区分“要找的问题”和“被检索的文档”。如果换成其他 embedding 模型，要查看该模型的官方说明，不要机械照搬这句前缀。

## 7. 编写索引构建脚本

新建 `scripts/build_index.py`：

```python
from app.chunker import chunk_documents
from app.config import settings
from app.loader import load_directory
from app.retriever import VectorRetriever


def main() -> None:
    documents = load_directory(settings.knowledge_dir)
    chunks = chunk_documents(
        documents,
        max_chars=settings.max_chars,
        overlap_chars=settings.overlap_chars,
    )

    print(f"documents={len(documents)} chunks={len(chunks)}")
    for chunk in chunks:
        heading = " > ".join(chunk.heading_path)
        print(f"- {chunk.chunk_id} | {chunk.source} | {heading} | {len(chunk.text)} chars")

    retriever = VectorRetriever(
        qdrant_path=str(settings.qdrant_path),
        collection_name=settings.collection_name,
        embedding_model=settings.embedding_model,
    )
    retriever.recreate_collection()
    retriever.index(chunks, batch_size=settings.batch_size)

    count = retriever.client.count(
        collection_name=settings.collection_name,
        exact=True,
    ).count
    if count != len(chunks):
        raise RuntimeError(f"索引数量不一致: expected={len(chunks)} actual={count}")
    print(f"index ready: collection={settings.collection_name} points={count}")


if __name__ == "__main__":
    main()
```

在项目根目录执行：

```bash
source .venv/bin/activate
python -m scripts.build_index
```

第一次执行会下载 embedding 模型。验收时不要只看“命令没有报错”，至少检查：

1. `documents=3`；
2. `chunks` 大于等于 3；
3. 每条 chunk 都打印来源和标题路径；
4. 最后一行的 `points` 与 `chunks` 相等；
5. `data/qdrant` 下出现持久化文件。

如果 `points` 少于 `chunks`，通常是多个 point 使用了同一个 ID，被 upsert 覆盖。这里把来源、标题路径、序号和正文一起参与哈希，就是为了避免这个问题。

## 8. 写一个可观察的检索命令

新建 `scripts/search.py`：

```python
import argparse

from app.config import settings
from app.retriever import VectorRetriever


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("query")
    parser.add_argument("--top-k", type=int, default=5)
    args = parser.parse_args()

    retriever = VectorRetriever(
        qdrant_path=str(settings.qdrant_path),
        collection_name=settings.collection_name,
        embedding_model=settings.embedding_model,
    )
    hits = retriever.search(args.query, top_k=args.top_k)

    for index, hit in enumerate(hits, start=1):
        print(f"\n[{index}] score={hit.score:.4f}")
        print(f"source={hit.source}")
        print(f"heading={' > '.join(hit.heading_path)}")
        print(hit.text)


if __name__ == "__main__":
    main()
```

先测试语义接近的问题：

```bash
python -m scripts.search "DSP 通道耗尽时，Add 命令应该返回什么？" --top-k 3
```

正确的结构应当是：

- 前几名至少命中 `演示网关错误码 > E410：资源不足`；
- 或命中 `H.248 媒体网关测试规则 > Add 命令 > 资源不足`；
- 输出中能看到来源文件，而不是只有一段孤立文本。

再测试日志安全：

```bash
python -m scripts.search "日志里能不能记录完整手机号码和访问令牌？" --top-k 3
```

应命中 `日志字段字典 > SECURITY` 或错误码文档里的日志约束。

最后故意问一个知识库没有的问题：

```bash
python -m scripts.search "设备支持几个千兆以太网口？" --top-k 3
```

向量数据库仍会返回 Top K，因为“最相似”不代表“足够相关”。这就是下一篇需要解决的关键问题：评测、阈值、混合检索与拒答。

## 9. 我在实际开发中如何判断这一阶段完成

我不会用“看起来搜到了”作为完成条件。至少要有下面这张检查表：

| 检查项 | 通过标准 |
|---|---|
| 文档可追踪 | 每个结果都有 source、title、heading_path |
| 重复构建稳定 | 文档不变时 chunk_id 不变 |
| 数量一致 | Qdrant point 数等于 chunk 数 |
| 关键事实可检索 | E410、ServiceChange、日志脱敏问题能进入 Top 3 |
| 未知问题可识别 | 已记录低相关问题，留给阈值评测处理 |
| 版本可追溯 | `requirements.lock.txt` 已生成 |

到这里，我们完成的是一个最小但工程上闭环的向量检索系统。它已经有了数据来源、稳定 ID、持久化索引和人工验收点，不再只是 Notebook 里的一次 `similarity_search()`。

## 10. 常见问题排查

### 模型下载超时

先确认代理或 Hugging Face 镜像配置。也可以提前下载模型并把 `.env` 中的 `EMBEDDING_MODEL` 改成本地绝对路径。不要在失败后频繁删除缓存，断点下载通常可以复用。

### `database is locked`

Qdrant 本地模式不适合多个进程同时打开同一目录。构建索引时关闭正在运行的检索服务；进入 API 阶段后建议切换到 Docker/服务端 Qdrant。

### 搜索分数很高但答案不对

先打印完整 chunk，依次检查：

1. 标题是否被错误拼接；
2. chunk 是否包含多个不相关主题；
3. query 是否太短；
4. 文档是否存在互相冲突的版本；
5. embedding 模型是否适合中文。

不要第一反应就换更大的生成模型。此时大模型还没有参与，问题一定在数据、切片或检索。

### 修改文档后还是搜到旧内容

本篇构建脚本会删除并重建 collection，所以适合开发期。如果改成增量更新，需要额外维护：

- `document_id → chunk_id` 映射；
- 删除文档时同步删除旧 point；
- 文档版本和更新时间；
- 内容 hash 没变化时跳过向量计算。

这些属于生产化内容，后面的 Dify 知识库篇会展示异步索引和更新状态的处理方式。

## 下一篇

下一篇会在同一份数据上加入：

- 可提交到 Git 的检索测试集；
- Recall@K、MRR 和失败案例输出；
- 中文 BM25；
- Dense + BM25 的 RRF 混合排序；
- 无答案阈值的确定方法。

只有把“检索好不好”变成脚本能回答的问题，RAG 调优才不是凭感觉改参数。

## 参考资料

- [Qdrant Python Client](https://github.com/qdrant/qdrant-client)
- [BAAI bge-small-zh-v1.5 模型说明](https://huggingface.co/BAAI/bge-small-zh-v1.5)
- [Sentence Transformers 文档](https://www.sbert.net/)
