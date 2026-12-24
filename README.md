<div align="center">

<img src="logo.png" alt="HomeHamster Logo" width="200"/>

# 🐹 HomeHamster

### 你的小仓鼠家庭管理助手

*吱吱！让小仓鼠帮你管好家里的每一分钱和每一件物品吧～*

</div>

---

> 🐹 *"吱吱～你好呀！我是 HomeHamster，你的家庭管理小帮手！*
> *我会帮你记账本、管仓库，还能给你出主意～*
> *不用操心琐事，交给小仓鼠就好啦！"*

---

## 🌟 小仓鼠会什么呀？

| 能力 | 小仓鼠说 |
|------|----------|
| 🤖 **主从 Agent 协作** | 我只跟你聊天，活儿交给记账小助手和库存小助手去干～ |
| 📊 **双模式切换** | 想跟我聊天就聊天，想自己看表格就看表格～怎么方便怎么来！ |
| 📋 **数据查询页面** | 账目、物品、类别，全都能用小爪子在表格里翻来翻去～ |
| 📈 **统计概览** | 花了多少、还剩多少、什么东西快过期了，小仓鼠全帮你算得清清楚楚！ |
| 🔧 **前端设置面板** | 点点齿轮按钮就能调教小仓鼠～ |
| 🤖 **多供应商 LLM** | OpenAI / Claude / DeepSeek / 智谱 / Ollama 都能接，想用哪个用哪个！ |
| 🐹 **Agent 人设配置** | 给小仓鼠起名字、换头像、定性格，独一无二的小家伙！ |

---

## 🏗️ 小仓鼠的技术底子

| 层级 | 技术栈 |
|------|--------|
| 后端 | Python 3.11+ / FastAPI |
| 数据库 | PostgreSQL 16 + pgvector |
| 前端 | Next.js 14 / React 18 / Tailwind CSS |
| AI 交互 | 多供应商 LLM 适配层 + Vercel AI SDK (SSE 流式) |
| 数据库驱动 | asyncpg (异步，跑得快快哒) |

---

## 📁 小仓鼠的窝长这样

```
HomeHamster/
├── docker-compose.yml              # 🏠 小仓鼠的数据库小窝
├── backend/                         # 后端服务
│   ├── app/
│   │   ├── main.py                  # FastAPI 入口（小仓鼠的大门）
│   │   ├── config.py                # 配置文件
│   │   ├── database.py              # asyncpg 异步连接池
│   │   ├── models/                  # Pydantic 数据模型
│   │   ├── routers/
│   │   │   ├── agent.py             # Agent 对话接口 (SSE 流式)
│   │   │   ├── config.py            # 配置管理 (LLM + Agent 人设)
│   │   │   ├── account.py           # 账目 CRUD
│   │   │   ├── inventory.py         # 物品仓储 CRUD
│   │   │   ├── category.py          # 物品类别 CRUD
│   │   │   ├── ledger.py            # 账本 CRUD
│   │   │   ├── location.py          # 存储地点 CRUD（仿账本）
│   │   │   └── summary.py           # 统计概览
│   │   └── services/
│   │       ├── agent_service.py     # 对话编排（主从调度主流程）
│   │       ├── agent_manager.py     # 全局 Agent 实例 + 主 Agent 提示词
│   │       ├── orchestrator.py      # 主 Agent 编排器（派发 / 聚合 / 事件）
│   │       ├── agents/              # 子 Agent
│   │       │   ├── base.py          #   子 Agent 运行框架（独立 agent loop）
│   │       │   ├── bookkeeping.py   #   📒 记账子 Agent
│   │       │   ├── inventory.py     #   📦 库存子 Agent
│   │       │   └── registry.py      #   注册表（新增子 Agent 只需加一行）
│   │       ├── llm_provider.py      # 多供应商 LLM 适配层
│   │       ├── history_service.py   # 对话历史（滑动窗口 + 摘要）
│   │       ├── tools.py             # Function Calling 工具（按子 Agent 分组）
│   │       └── crud.py              # 数据库 CRUD 操作
│   ├── tests/
│   │   └── test_master_slave.py     # 主从架构验证脚本（无需数据库/LLM）
│   ├── sql/init.sql                 # 建表脚本 (含 pgvector + 配置表)
│   ├── requirements.txt
│   └── .env.example
├── frontend/                         # 前端应用
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   └── globals.css
│   ├── components/
│   │   ├── Chat.tsx                 # 对话组件 (支持嵌入式布局)
│   │   ├── Dashboard.tsx             # 数据管理容器 + 概览面板
│   │   ├── AccountView.tsx          # 账目管理视图 (表格+筛选+分页)
│   │   ├── InventoryView.tsx        # 物品管理视图 (地点切换栏+地点维护+表格+筛选+分页)
│   │   ├── CategoryView.tsx         # 类别管理视图
│   │   └── Settings.tsx             # 设置弹窗
│   ├── lib/
│   │   └── api.ts                   # API 辅助函数 (含类型定义)
│   ├── next.config.js
│   ├── tailwind.config.ts
│   └── package.json
```

---

## 🚀 召唤小仓鼠！

### 第 1 步：给小仓鼠搭个数据库窝 🏠

```bash
docker-compose up -d
```

> 小仓鼠歪了歪头："这是给我住的呀？好暖和～"

### 第 2 步：启动后端服务 ⚙️

```bash
cd backend
pip install -r requirements.txt
cp .env.example .env    # 配置数据库连接
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

> 小仓鼠搓了搓小爪子："后端跑起来啦！吱吱～"

### 第 3 步：启动前端界面 🎨

```bash
cd frontend
npm install
npm run dev
```

> 小仓鼠眨了眨眼睛："打开浏览器看看我吧～"

### 第 4 步：第一次见小仓鼠要做的配置 ⚙️

1. 打开 http://localhost:3000
2. 点击右上角 **⚙️ 设置** 按钮
3. 在「模型配置」Tab 中添加你的 LLM 配置：
   - 选择供应商（OpenAI / Claude / DeepSeek / Ollama 等）
   - 填入 API Key、模型名称
   - 点击「激活」让它生效～
4. 在「Agent 人设」Tab 中给小仓鼠起个名字、选个头像、定个性格吧！
5. 想让早报和提醒主动找你？在「🔔 通知渠道」Tab 里开启 Bark 推送（填 `device_key`）
   或控制台日志，再点「发送测试通知」验证～同一时间只启用一个渠道。

> 小仓鼠满怀期待地看着你："给我起个什么名字好呢？吱吱～"

---

## 🔄 两种模式，怎么舒服怎么来

<div align="center">
<img src="assets/hamster_chat.png" alt="聊天中的小仓鼠" width="160" />
</div>

| 模式 | 小仓鼠的说明 |
|------|-------------|
| **🤖 Agent 对话** | 跟我聊天就行！"记一笔奶茶 15 块" "家里还有几包纸巾？" 我都能搞定～ |
| **📊 数据管理** | 想自己翻翻看也行！仪表盘、今日简报、账目、物品（含存储地点维护）、类别、记忆，想看哪个点哪个～ |

顶部导航栏随时切换，你的选择小仓鼠会记在心里（localStorage）哦！

---

## 🤖 主从 Agent 协作，小仓鼠的小团队

小仓鼠不是一个人在战斗 —— 它是**主管**，只跟你聊天、只负责理解你说的话，
具体的活儿派给两个小助手：

```
                    ┌──────────────────────────┐
   你  ────────────▶ │  主 Agent（小仓鼠主管）    │
                    │  理解 / 拆解 / 派发 / 汇总 │
                    └───────────┬──────────────┘
                                │ delegate_to_*（可并行）
                 ┌──────────────┴───────────────┐
                 ▼                              ▼
        ┌─────────────────┐           ┌─────────────────┐
        │ 📒 记账小助手    │           │ 📦 库存小助手    │
        │ 收支 / 账本 / 统计│           │ 入库 / 领用 / 查询│
        └─────────────────┘           └─────────────────┘
```

| 角色 | 负责什么 | 手里有什么工具 |
|------|----------|----------------|
| 🐹 **主 Agent** | 听懂你的需求、拆成子任务、分派、把结果讲给你听 | 只有「派活」工具，**不直接碰数据库** |
| 📒 **记账子 Agent** | 记录收支、查询消费统计、查看账本 | `add_expense` / `check_expense` / `list_ledgers` |
| 📦 **库存子 Agent** | 物品入库、领用消耗、查询库存与位置、类别与存储地点管理 | `add_inventory` / `consume_inventory` / `check_inventory` / `list_locations` / `inventory_type` / `complete_event` |

**一句话里有两件事，两个小助手同时开工：**

> "买了一箱牛奶 60 块"

主 Agent 会同时派出两个任务 —— 记账小助手记一笔「-¥60 / 购物」，
库存小助手把「牛奶 +1 箱」入库（绑定物品类别与存储地点，未指定位置时自动绑定默认地点），最后主 Agent 合成一句话回给你，
界面上会显示「🐹 分工执行」的执行轨迹，谁在干活一目了然。

**想加新能力？** 在 `backend/app/services/agents/` 下加个子 Agent 类并注册即可，
主 Agent 的提示词花名册、派发工具、前端展示都会自动同步。

**每个 Agent 可以用不同的模型。** 在设置 →「🧩 Agent 模型」Tab 里，
给主 Agent 和各子 Agent 分别绑定 LLM 配置（存于 `agent_model_bindings` 表）：

- 子 Agent 未绑定时自动跟随主 Agent 的模型
- 典型玩法：主 Agent 用强模型（GPT-4o / Claude）做编排理解，
  子 Agent 用轻量模型（gpt-4o-mini / DeepSeek）干活，省钱又提效
- 修改后立即热生效，无需重启

> 验证这套架构不用数据库也不用大模型：`cd backend && python tests/test_master_slave.py`

---

## 🤖 多供应商 LLM 适配

小仓鼠不挑食，这些大模型都能吃：

| 供应商 | Provider | 小仓鼠备注 |
|--------|----------|-----------|
| OpenAI | `openai` | GPT-4o 系列，经典口味～ |
| Anthropic | `anthropic` | Claude 3.5 Sonnet，优雅的口味～ |
| DeepSeek | `deepseek` | DeepSeek-Chat，国产好味道～ |
| 智谱 GLM | `zhipu` | GLM-4，也是国产的哦～ |
| Ollama | `ollama` | 本地部署，自给自足，免费吃到饱！ |
| 自定义 | `custom` | 任何 OpenAI 兼容接口都行，不挑食～ |

适配层通过 `llm_provider.py` 统一抽象：
- `OpenAICompatibleProvider` — 一把覆盖所有 OpenAI 兼容供应商
- `AnthropicProvider` — 单独适配 Claude 的工具调用和消息格式
- `create_provider(config)` — 工厂方法，根据配置生成对应实例

---

## 🗄️ 小仓鼠的记账本

<div align="center">
<img src="assets/hamster_inventory.png" alt="整理物品的小仓鼠" width="160" />
</div>

| 表名 | 小仓鼠的说明 |
|------|-------------|
| `accounts` | 账目表 — 每一笔收支都记得清清楚楚，小仓鼠从不糊涂！ |
| `ledgers` | 账本表 — 多账本分账管理（默认账本、图标、颜色、排序） |
| `item_categories` | 物品类别表 — 把东西分门别类，小仓鼠的强迫症～ |
| `storage_locations` | 存储地点表 — 仿账本维护冰箱/厨房柜子/储藏室等地点（含物品统计） |
| `inventory` | 物品仓储表 — 家里有什么、在哪儿、还剩多少，全知道！(location_id 绑定存储地点、category_id 绑定类别，保留 location 文本兼容自由位置，含 JSONB 自定义属性) |
| `agent_memories` | Agent 记忆表 — 小仓鼠的长期记忆，用 pgvector 向量存储，忘不了你～ |
| `llm_configs` | LLM 配置表 — 存着各种大模型的连接方式 |
| `agent_configs` | Agent 人设配置表 — 小仓鼠的性格档案 |
| `notify_channels` | 通知渠道表 — Bark / 控制台日志的推送配置 |

---

## 📡 API 接口一览

### 🤖 Agent 对话
- `POST /api/agent/chat` — SSE 流式对话，跟小仓鼠聊天就靠它！

### ⚙️ 配置管理
- `GET /api/configs/providers` — 看看小仓鼠支持哪些供应商
- `GET /api/configs/llm` — 查询所有 LLM 配置
- `POST /api/configs/llm` — 创建 LLM 配置
- `PUT /api/configs/llm/{id}` — 更新 LLM 配置
- `DELETE /api/configs/llm/{id}` — 删除 LLM 配置
- `POST /api/configs/llm/{id}/activate` — 激活 LLM 配置
- `GET /api/configs/agent` — 查询所有 Agent 人设
- `POST /api/configs/agent` — 创建 Agent 人设
- `PUT /api/configs/agent/{id}` — 更新 Agent 人设
- `DELETE /api/configs/agent/{id}` — 删除 Agent 人设
- `POST /api/configs/agent/{id}/activate` — 激活 Agent 人设

### 🔔 通知渠道
- `GET /api/notify/channel` — 查询通知渠道配置
- `PUT /api/notify/channel` — 保存 / 启用通知渠道（Bark / 控制台）
- `POST /api/notify/test` — 发送测试通知

### 📋 账目 / 账本 / 类别 / 物品仓储 / 存储地点 CRUD

<div align="center">
<img src="assets/hamster_money.png" alt="记账的小仓鼠" width="160" />
</div>

- `GET/POST /api/ledgers` · `GET/PUT/DELETE /api/ledgers/{id}` — 账本管理（`?with_stats=true` 含统计）
- `GET/POST /api/locations` · `GET/PUT/DELETE /api/locations/{id}` — 存储地点管理（仿账本，`?with_stats=true` 含物品种类数与总数量；默认地点或有物品关联的地点不可删除，改名同步物品位置）
- `GET/POST /api/inventory` · `GET/PUT/DELETE /api/inventory/{id}` — 物品管理（支持 `location_id` 筛选与写入，与 `location` 文本自动同步）
- `GET/POST /api/categories` · `GET/PUT/DELETE /api/categories/{id}` — 物品类别管理

详见 http://localhost:8000/docs — 小仓鼠把所有接口都整理好啦～

### 📈 统计概览

<div align="center">
<img src="assets/hamster_think.png" alt="思考中的小仓鼠" width="160" />
</div>

- `GET /api/summary/overview` — 总览数据（收支汇总、分类排行、近7天趋势）
- `GET /api/summary/inventory-stats` — 库存统计（总览、低库存预警、临期预警、过期提醒）
- `GET /api/summary/accounts/count` — 账目总数（分页计算用）
- `GET /api/summary/inventory/count` — 物品总数（分页计算用）

---

<div align="center">

<img src="assets/hamster_sleep.png" alt="睡觉的小仓鼠" width="180" />

### 🐹 吱吱～谢谢你让小仓鼠来帮忙！

*HomeHamster — 用爱管理你的小家*

</div>
