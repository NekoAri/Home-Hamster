"""
HomeHamster Pydantic 数据模型 / Schema 定义
用于请求参数校验和响应数据序列化
"""

from pydantic import BaseModel, Field
from datetime import datetime, date
from typing import Optional, Any


# ============================================================
# 账目相关 Schema
# ============================================================

class LedgerCreate(BaseModel):
    """创建账本请求"""
    name: str = Field(..., max_length=100, description="账本名称")
    icon: str = Field("📔", max_length=20, description="账本图标(emoji)")
    color: str = Field("orange", max_length=20, description="显示颜色")
    description: Optional[str] = Field(None, description="账本描述")
    is_default: bool = Field(False, description="是否设为默认账本")
    sort_order: int = Field(0, description="排序权重")


class LedgerUpdate(BaseModel):
    """更新账本请求"""
    name: Optional[str] = Field(None, max_length=100)
    icon: Optional[str] = Field(None, max_length=20)
    color: Optional[str] = Field(None, max_length=20)
    description: Optional[str] = None
    is_default: Optional[bool] = None
    sort_order: Optional[int] = None


class LedgerResponse(BaseModel):
    """账本响应"""
    id: int
    name: str
    icon: str
    color: str
    description: Optional[str]
    is_default: bool
    sort_order: int
    created_at: datetime
    updated_at: datetime


class LedgerWithStatsResponse(LedgerResponse):
    """账本响应（含统计信息）"""
    record_count: int = 0
    total_expense: float = 0.0
    total_income: float = 0.0


class AccountCreate(BaseModel):
    """创建账目请求"""
    amount: float = Field(..., description="金额（正数收入，负数支出）")
    category: str = Field(..., max_length=50, description="分类")
    type: str = Field("expense", description="类型: expense(支出) / income(收入)")
    ledger_id: Optional[int] = Field(None, description="所属账本ID，不传则用默认账本")
    occurred_at: Optional[datetime] = Field(None, description="发生时间，默认当前时间")
    note: Optional[str] = Field(None, description="备注")


class AccountUpdate(BaseModel):
    """更新账目请求"""
    amount: Optional[float] = None
    category: Optional[str] = Field(None, max_length=50)
    type: Optional[str] = None
    ledger_id: Optional[int] = None
    occurred_at: Optional[datetime] = None
    note: Optional[str] = None


class AccountResponse(BaseModel):
    """账目响应"""
    id: int
    amount: float
    category: str
    type: str
    ledger_id: int
    ledger_name: Optional[str] = None
    occurred_at: datetime
    note: Optional[str]
    created_at: datetime
    updated_at: datetime


# ============================================================
# 存储地点相关 Schema（仿照账本）
# ============================================================

class LocationCreate(BaseModel):
    """创建存储地点请求"""
    name: str = Field(..., max_length=100, description="地点名称")
    icon: str = Field("🏠", max_length=20, description="地点图标(emoji)")
    color: str = Field("orange", max_length=20, description="显示颜色")
    description: Optional[str] = Field(None, description="地点描述")
    is_default: bool = Field(False, description="是否设为默认地点")
    sort_order: int = Field(0, description="排序权重")


class LocationUpdate(BaseModel):
    """更新存储地点请求"""
    name: Optional[str] = Field(None, max_length=100)
    icon: Optional[str] = Field(None, max_length=20)
    color: Optional[str] = Field(None, max_length=20)
    description: Optional[str] = None
    is_default: Optional[bool] = None
    sort_order: Optional[int] = None


class LocationResponse(BaseModel):
    """存储地点响应"""
    id: int
    name: str
    icon: str
    color: str
    description: Optional[str]
    is_default: bool
    sort_order: int
    created_at: datetime
    updated_at: datetime


class LocationWithStatsResponse(LocationResponse):
    """存储地点响应（含统计信息：物品种类数、物品总数量）"""
    item_count: int = 0
    total_quantity: int = 0


# ============================================================
# 物品类别相关 Schema
# ============================================================

class CategoryCreate(BaseModel):
    """创建物品类别请求"""
    name: str = Field(..., max_length=100, description="类别名称")
    code: str = Field(..., max_length=50, description="类别编号")
    description: Optional[str] = Field(None, description="类别描述")


class CategoryUpdate(BaseModel):
    """更新物品类别请求"""
    name: Optional[str] = Field(None, max_length=100)
    code: Optional[str] = Field(None, max_length=50)
    description: Optional[str] = None


class CategoryResponse(BaseModel):
    """物品类别响应"""
    id: int
    name: str
    code: str
    description: Optional[str]
    created_at: datetime
    updated_at: datetime


# ============================================================
# 物品仓储相关 Schema
# ============================================================

class InventoryCreate(BaseModel):
    """创建物品库存请求"""
    name: str = Field(..., max_length=200, description="物品名称")
    barcode: Optional[str] = Field(None, max_length=100, description="物品条码")
    category_id: Optional[int] = Field(None, description="关联类别 ID")
    quantity: int = Field(0, ge=0, description="数量")
    unit: str = Field("个", max_length=20, description="单位")
    location_id: Optional[int] = Field(None, description="关联存储地点 ID")
    location: Optional[str] = Field(None, max_length=100, description="存放位置（不传 location_id 时可用自由文本）")
    expiry_date: Optional[date] = Field(None, description="过期时间")
    custom_attrs: dict[str, Any] = Field(default_factory=dict, description="自定义属性")


class InventoryUpdate(BaseModel):
    """更新物品库存请求"""
    name: Optional[str] = Field(None, max_length=200)
    barcode: Optional[str] = Field(None, max_length=100)
    category_id: Optional[int] = None
    quantity: Optional[int] = Field(None, ge=0)
    unit: Optional[str] = Field(None, max_length=20)
    location_id: Optional[int] = None
    location: Optional[str] = Field(None, max_length=100)
    expiry_date: Optional[date] = None
    custom_attrs: Optional[dict[str, Any]] = None


class InventoryResponse(BaseModel):
    """物品库存响应"""
    id: int
    name: str
    barcode: Optional[str]
    category_id: Optional[int]
    category_name: Optional[str] = None
    quantity: int
    unit: str
    location_id: Optional[int] = None
    location: Optional[str]
    expiry_date: Optional[date]
    custom_attrs: dict[str, Any]
    created_at: datetime
    updated_at: datetime


# ============================================================
# Agent 对话相关 Schema
# ============================================================

class ChatMessage(BaseModel):
    """对话消息"""
    role: str = Field(..., description="角色: user / assistant / tool")
    content: str = Field(..., description="消息内容")


class ChatRequest(BaseModel):
    """Agent 对话请求（v3: 使用 session_id + content 替代全量 messages）"""
    session_id: str = Field(..., description="对话会话 ID")
    content: str = Field(..., description="用户最新消息内容")
    user_id: str = Field("default", description="用户标识")
    defer_to_night: bool = Field(False, description="是否攒到夜间批处理（勾选后不即时执行对话）")


class DeferredSettingsUpdate(BaseModel):
    """夜间批处理设置更新"""
    enabled: bool = Field(True, description="是否开启夜间批处理定时任务")
    hour: int = Field(23, ge=0, le=23, description="执行小时（Asia/Shanghai）")
    minute: int = Field(0, ge=0, le=59, description="执行分钟")


class DeferredRunResult(BaseModel):
    """夜间批处理手动触发结果"""
    total: int
    succeeded: int
    failed: int


class SessionCreateRequest(BaseModel):
    """创建对话会话请求"""
    user_id: str = Field("default", description="用户标识")
    title: Optional[str] = Field(None, description="会话标题（可选）")


class SessionUpdateRequest(BaseModel):
    """更新会话请求"""
    title: Optional[str] = Field(None, max_length=200, description="会话标题")


# ============================================================
# LLM 配置相关 Schema
# ============================================================

class LLMConfigCreate(BaseModel):
    """创建 LLM 配置请求"""
    name: str = Field(..., max_length=100, description="配置名称")
    provider: str = Field(..., max_length=50, description="供应商: openai/anthropic/ollama/deepseek/zhipu/custom")
    api_key: str = Field("", description="API 密钥")
    base_url: Optional[str] = Field(None, description="API 基础 URL")
    model_name: str = Field(..., max_length=100, description="模型名称")
    embedding_model: Optional[str] = Field(None, description="嵌入模型名称")
    temperature: float = Field(0.7, ge=0, le=2, description="采样温度")
    max_tokens: int = Field(4096, ge=1, description="最大 token 数")
    is_active: bool = Field(False, description="是否激活")


class LLMConfigUpdate(BaseModel):
    """更新 LLM 配置请求"""
    name: Optional[str] = Field(None, max_length=100)
    provider: Optional[str] = Field(None, max_length=50)
    api_key: Optional[str] = None
    base_url: Optional[str] = None
    model_name: Optional[str] = Field(None, max_length=100)
    embedding_model: Optional[str] = None
    temperature: Optional[float] = Field(None, ge=0, le=2)
    max_tokens: Optional[int] = Field(None, ge=1)
    is_active: Optional[bool] = None


class LLMConfigResponse(BaseModel):
    """LLM 配置响应（列表展示时不返回完整 api_key）"""
    id: int
    name: str
    provider: str
    api_key: str  # 返回时会被截断处理
    base_url: Optional[str]
    model_name: str
    embedding_model: Optional[str]
    temperature: float
    max_tokens: int
    is_active: bool
    created_at: datetime
    updated_at: datetime


# ============================================================
# Agent 人设配置相关 Schema
# ============================================================

class AgentConfigCreate(BaseModel):
    """创建 Agent 人设配置请求"""
    name: str = Field(..., max_length=50, description="Agent 名字")
    avatar: str = Field("🐹", max_length=20, description="Agent 头像 emoji")
    personality: str = Field("", description="性格描述")
    system_prompt: Optional[str] = Field(None, description="自定义系统提示词")
    llm_config_id: Optional[int] = Field(None, description="关联 LLM 配置 ID")
    temperature: float = Field(0.7, ge=0, le=2, description="对话温度")
    is_active: bool = Field(False, description="是否激活")


class AgentConfigUpdate(BaseModel):
    """更新 Agent 人设配置请求"""
    name: Optional[str] = Field(None, max_length=50)
    avatar: Optional[str] = Field(None, max_length=20)
    personality: Optional[str] = None
    system_prompt: Optional[str] = None
    llm_config_id: Optional[int] = None
    temperature: Optional[float] = Field(None, ge=0, le=2)
    is_active: Optional[bool] = None


class AgentConfigResponse(BaseModel):
    """Agent 人设配置响应"""
    id: int
    name: str
    avatar: str
    personality: str
    system_prompt: Optional[str]
    llm_config_id: Optional[int]
    temperature: float
    is_active: bool
    created_at: datetime
    updated_at: datetime


# ============================================================
# 通知渠道相关 Schema
# ============================================================

class NotifyChannelSave(BaseModel):
    """保存通知渠道配置请求（同 type 只保留一条）"""
    type: str = Field(..., max_length=30, description="渠道类型: bark / console")
    name: str = Field("", max_length=100, description="渠道名称")
    config: dict = Field(default_factory=dict, description="渠道参数")
    enabled: bool = Field(False, description="是否启用")


class NotifyChannelResponse(BaseModel):
    """通知渠道配置响应"""
    id: int
    type: str
    name: str
    config: dict
    enabled: bool
