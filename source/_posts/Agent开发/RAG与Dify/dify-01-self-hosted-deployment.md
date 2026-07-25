---
title: Dify 开发实战（一）—— Docker Compose 自托管、模型接入与部署验收
date: 2026-07-21 10:00:00
categories:
  - Agent开发
  - RAG与Dify
tags:
  - Dify
  - Docker Compose
  - 私有化部署
  - LLMOps
description: 从一台干净的 Linux 主机开始自托管 Dify，固定源码版本、配置模型与向量库，完成健康检查、数据持久化、备份和常见故障排查。
cover: /img/covers/articles/dify-01-self-hosted-deployment.png
top_img: /img/covers/articles/dify-01-self-hosted-deployment.png
---

> **系列导航：** [本地知识库](/2026/07/18/Agent开发/RAG与Dify/rag-01-local-knowledge-base/) → [混合检索与评测](/2026/07/19/Agent开发/RAG与Dify/rag-02-hybrid-retrieval-evaluation/) → [引用、拒答与防注入](/2026/07/20/Agent开发/RAG与Dify/rag-03-citation-api-guardrails/) → Dify 自托管（本文） → [Knowledge API 自动化](/2026/07/22/Agent开发/RAG与Dify/dify-02-knowledge-api-automation/) → [测试用例 Workflow](/2026/07/23/Agent开发/RAG与Dify/dify-03-testcase-workflow/)

## 为什么我选择先自托管

我在项目中用 Dify 编排过自动化测试工作流。测试需求、历史用例和设备日志都可能包含内部信息，因此在技术验证之后，必须回答三个问题：

1. 数据实际发送到哪里；
2. API Key 和模型凭据由谁保存；
3. 知识库、工作流和运行日志能否备份与恢复。

这也是本篇选择 Docker Compose 自托管的原因。文章使用的是官方当前 `docker/` 目录结构；Dify 更新较快，复现时要记录实际 Git commit，而不是只写一句“使用最新版”。

> 本文中的域名、IP、密钥和模型名均为本地演示值。真实项目的内网部署信息没有写入文章。

## 1. 部署目标与机器要求

完成后应具备：

- `http://127.0.0.1/install` 可完成管理员初始化；
- Console、API、Worker、Plugin Daemon、数据库、Redis 和向量库状态正常；
- 能配置一个对话模型和一个 embedding 模型；
- 重启容器后知识库和工作流仍然存在；
- 能明确记录 Dify commit、Compose 配置和环境变量备份；
- API Key 只保存在服务端。

官方仓库给出的最低资源是 2 核 CPU、4 GiB 内存。这个配置适合功能验证；如果还在同一台机器运行本地大模型，模型所需的内存和显存要另算。

确认基础环境：

```bash
docker version
docker compose version
git --version
free -h
df -h
```

官方当前 Docker README 要求 Docker Compose v2.24.0 或更高。若命令仍是旧的 `docker-compose`，先升级 Compose 插件，不要修改官方 YAML 去迁就过旧版本。

## 2. 拉取源码并固定版本

```bash
git clone https://github.com/langgenius/dify.git
cd dify
git fetch --tags
```

生产或作品集复现都不建议长期跟随 `main`。先查看官方 Release，再选择一个稳定 tag：

```bash
git tag --sort=-version:refname | head -n 10
git checkout <选择的稳定版本标签>
```

记录当前版本：

```bash
git describe --tags --always
git rev-parse HEAD
```

我会把这两个输出放进交付记录。以后发生“同样配置但界面和接口不一样”时，首先比较 commit，而不是盲目清缓存。

## 3. 理解官方 Compose 目录

进入部署目录：

```bash
cd docker
ls
```

当前官方结构的核心是：

```text
docker/
├── .env.example
├── docker-compose.yaml
├── envs/
│   ├── common.env
│   ├── middleware.env
│   └── vectorstores/
├── nginx/
├── ssrf_proxy/
└── volumes/
```

配置加载关系可以理解为：

```text
envs/*.env 提供分类默认值
              │
              ▼
       根目录 .env 覆盖
              │
              ▼
     docker-compose.yaml
```

官方文档说明根目录 `.env` 的优先级更高。因此自定义项优先写在 `.env`，不要同时修改多个 env 文件，最后自己也无法判断哪个值生效。

## 4. 创建配置并留下差异记录

```bash
cp .env.example .env
```

先把原始模板保存到部署记录，而不是直接覆盖后忘记改了什么：

```bash
git diff --no-index .env.example .env
```

第一次启动可以保留大部分默认值，但至少检查：

```dotenv
# 浏览器访问地址。仅本机验证时可以留空，由同源地址推导。
CONSOLE_API_URL=
CONSOLE_WEB_URL=
SERVICE_API_URL=
APP_API_URL=
APP_WEB_URL=

# 对外文件地址。反向代理部署后必须改成浏览器能访问的 HTTPS 地址。
FILES_URL=

# 标准 Compose 内部 API 地址通常保持默认。
SERVER_CONSOLE_API_URL=http://api:5001

# 向量数据库类型。可用项以当前版本 envs/vectorstores 为准。
VECTOR_STORE=weaviate
```

不同版本默认向量库可能变化，因此不要照抄别人几年前的 `VECTOR_STORE`。查看当前版本支持项：

```bash
find envs/vectorstores -maxdepth 1 -type f -print
```

### 4.1 生成应用密钥

搜索 `.env.example` 中需要手工替换的安全项：

```bash
grep -nE 'SECRET|PASSWORD|API_KEY|TOKEN' .env.example
```

使用密码管理器保存生成结果。示例：

```bash
openssl rand -base64 42
```

把结果填入对应的 `SECRET_KEY` 等字段。不要把真实 `.env` 提交到 Git，也不要截图发到作品集。

### 4.2 端口冲突

检查 80、443、5432、6379 等端口：

```bash
ss -lntp
```

标准 Compose 会通过 Nginx 暴露 Web 服务，数据库等中间件通常只在 Docker 网络内使用。如果本机 80 已被占用，在 `.env` 中按当前模板提供的 Nginx 端口变量调整，不要把 PostgreSQL、Redis 直接暴露到公网。

## 5. 启动并观察，而不是启动后立刻访问

```bash
docker compose config --quiet
docker compose up -d
docker compose ps
```

`docker compose config --quiet` 会提前发现 YAML 和变量插值问题。

第一次启动需要拉取多个镜像。观察日志：

```bash
docker compose logs --tail=200 api
docker compose logs --tail=200 worker
docker compose logs --tail=200 nginx
```

如果不确定服务名，先执行：

```bash
docker compose config --services
```

验收时我不会只看容器是否 `Up`。至少检查：

```bash
curl -I http://127.0.0.1/install
curl -I http://127.0.0.1/
```

然后浏览器打开：

```text
http://127.0.0.1/install
```

完成管理员创建。初始化页只应在首次部署出现；若每次重启都重新初始化，说明数据库卷没有正确持久化。

## 6. 配置模型 Provider

Dify 的对话模型和 embedding 模型是两种用途：

| 模型类型 | 用途 | 缺失时表现 |
|---|---|---|
| LLM | 工作流中的理解、生成和结构化输出 | LLM 节点无法运行 |
| Text Embedding | 高质量知识库向量索引 | 文档索引失败或无法选择高质量索引 |
| Rerank（可选） | 对召回候选重新排序 | 不影响基本检索，但可能影响精排效果 |

进入 Dify 设置中的 Model Provider 页面。新版本通常通过 Provider 插件安装和配置模型；具体名称以当前版本界面为准。

配置完成后分别做最小验证：

1. 新建一个空白 Workflow；
2. Start 后接 LLM 节点；
3. Prompt 只输入“返回 OK”；
4. 运行一次，确认模型认证、地址和模型名正确；
5. 创建一个测试知识库并选择高质量索引；
6. 上传一段短文本，确认 embedding 模型可用。

如果使用 OpenAI 兼容网关，要特别检查：

- Base URL 是否已经包含 `/v1`；
- Dify 容器能否访问该地址；
- `127.0.0.1` 在容器里代表容器自身，不代表宿主机；
- 模型名与网关返回值完全一致；
- HTTPS 自签证书是否被容器信任。

Linux 上连接宿主机服务可以给 Compose 增加明确的 host gateway 映射，或使用宿主机局域网 IP。不要在不知道网络边界的情况下把模型端口绑定到 `0.0.0.0`。

## 7. 建立部署验收记录

我会保存下面这些信息：

```bash
git describe --tags --always
git rev-parse HEAD
docker version
docker compose version
docker compose ps
docker compose images
```

还会记录四个不含密钥的验证结果：

| 项目 | 验收方法 | 结果 |
|---|---|---|
| Console | 登录并刷新页面 | 填实际结果 |
| LLM | 最小 Workflow 返回 OK | 填实际结果 |
| Embedding | 短文档索引完成 | 填实际结果 |
| 持久化 | `docker compose restart` 后数据仍存在 | 填实际结果 |

这种记录比“Dify 部署成功”的截图更有说服力，也能在面试中说明自己处理过部署边界。

## 8. 数据持久化与备份

先确认 Compose 实际挂载：

```bash
docker compose config | less
docker compose config --volumes
```

Dify 的状态不只在 PostgreSQL：

- PostgreSQL：账号、应用、工作流、知识库元数据；
- 向量库：文档向量；
- Storage：上传文件；
- Plugin 相关卷：插件数据；
- `.env`：部署配置和密钥。

完整恢复需要这些部分相互匹配。只备份数据库、不备份上传文件和向量数据，会得到“界面上有文档，但检索或文件预览异常”的半恢复状态。

### 8.1 备份原则

1. 备份前记录 commit；
2. 数据库使用数据库原生工具导出；
3. 文件和向量卷在一致性窗口内备份；
4. `.env` 加密保存；
5. 定期在另一台机器做恢复演练。

本文不直接给出一条通用的 `tar volumes/` 命令，因为不同版本的卷布局和数据库写入状态不同。实际操作前应先看当前 Compose 配置，并根据所用 PostgreSQL/向量库官方方法做一致性备份。

## 9. 反向代理与 HTTPS

本地验证完成后再接入域名。外层反向代理需要正确转发：

- 普通 HTTP 请求；
- Workflow streaming 使用的 SSE；
- 文件上传大小；
- 长连接超时；
- `X-Forwarded-Proto` 和真实 Host。

典型问题是页面能打开，但流式工作流运行到一半断开。需要检查外层代理的缓冲和超时，而不是先怀疑 LLM。

生产环境还要做到：

- 只开放 80/443；
- 管理控制台限制来源网络；
- 密钥由 Secrets 管理，不出现在镜像；
- 定期升级，但先在测试环境跑迁移；
- 升级前备份并阅读 Release Notes；
- API 使用单独的服务账号和最小权限。

## 10. 常见故障排查

### 10.1 Console 打开后接口 502

```bash
docker compose ps
docker compose logs --tail=200 nginx
docker compose logs --tail=200 api
```

常见原因：

- API 容器还在迁移数据库；
- 数据库连接失败；
- `.env` 内部地址被错误改成宿主机地址；
- 旧版配置文件与新版 Compose 混用。

### 10.2 Worker 一直重启

```bash
docker compose logs --tail=300 worker
docker compose logs --tail=200 redis
docker compose logs --tail=200 db
```

先定位第一条异常，不要只看最后一行“退出”。常见原因是数据库/Redis 不可达、环境变量缺失或迁移版本不一致。

### 10.3 文档一直处于 Queuing/Indexing

检查：

1. Worker 是否正常；
2. embedding Provider 是否可调用；
3. 向量库是否健康；
4. 文档解析服务是否报错；
5. 容器内是否能访问模型 Base URL；
6. 模型配额或速率限制。

### 10.4 Dify 访问不到宿主机 Ollama

错误配置：

```text
http://127.0.0.1:11434
```

在容器中它指向容器自身。应使用明确可达的宿主机地址，并确认防火墙和监听地址。可以从相关容器内进行只读连通性验证：

```bash
docker compose exec api sh
```

进入后使用镜像内已有工具检查 DNS/HTTP；不要为了临时排障把调试工具永久装进生产容器。

### 10.5 升级后环境变量失效

不要把旧 `.env` 直接覆盖新版 `.env.example`。正确做法：

1. 保存旧文件；
2. 查看新版 `.env.example`；
3. 对比新增、删除和改名字段；
4. 把自己的覆盖项迁移到新模板；
5. 执行 `docker compose config --quiet`；
6. 备份后再启动。

## 11. 本篇完成标准

只有同时满足以下条件，我才认为“Dify 部署完成”：

- 记录了 tag 和 commit；
- Compose 配置校验通过；
- 关键容器没有重启循环；
- 管理员初始化成功；
- LLM 最小工作流运行成功；
- 高质量知识库可以完成索引；
- 重启后数据仍在；
- 明确了数据库、向量库、文件和配置的备份范围；
- `.env` 和 API Key 没有进入 Git。

下一篇会跳过手工上传，直接使用 Dify Knowledge API 完成：创建知识库、上传三份脱敏文档、轮询异步索引、测试检索和重复执行保护。

## 参考资料

- [Dify 官方仓库与 Quick Start](https://github.com/langgenius/dify)
- [Dify 官方 Docker Compose 说明](https://github.com/langgenius/dify/blob/main/docker/README.md)
- [Dify API 鉴权与 Base URL](https://docs.dify.ai/en/api-reference/guides/get-started)
