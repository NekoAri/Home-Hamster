'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import {
  getProviders, listLLMConfigs, createLLMConfig, updateLLMConfig,
  deleteLLMConfig, activateLLMConfig,
  listAgentConfigs, createAgentConfig, updateAgentConfig,
  deleteAgentConfig, activateAgentConfig, getActiveAgent,
  getAgentModelBindings, setAgentModelBinding,
  getDeferredSettings, updateDeferredSettings, runDeferredNow,
  listNotifyChannels, saveNotifyChannel, sendTestNotification,
  type ProviderPreset, type LLMConfig, type AgentConfig,
  type AgentModelBinding, type DeferredSettings, type NotifyChannel,
} from '@/lib/api'
import Modal from './Modal'
import SwipeRow from './SwipeRow'

/**
 * HomeHamster 设置弹窗组件
 *
 * 五个功能 Tab：
 * 1. 模型配置 — 管理多供应商 LLM 配置（OpenAI / Claude / DeepSeek / Ollama 等）
 * 2. Agent人设 — 配置 Agent 名字、头像、性格、系统提示词
 * 3. Agent模型 — 为主 Agent 与各子 Agent 分别指定使用的模型
 * 4. 通知渠道 — 配置 Bark / 控制台日志渠道并发送测试通知
 * 5. 夜间批处理 — 勾选「夜间执行」消息的统一处理时间（可关闭）
 */

interface SettingsProps {
  onClose: () => void
  onAgentChange?: (agent: AgentConfig) => void
}

type SettingsTab = 'llm' | 'agent' | 'models' | 'notify' | 'night'

const SETTINGS_TABS: { key: SettingsTab; icon: string; label: string }[] = [
  { key: 'llm', icon: '🤖', label: '模型配置' },
  { key: 'agent', icon: '🐹', label: 'Agent人设' },
  { key: 'models', icon: '🧩', label: 'Agent模型' },
  { key: 'notify', icon: '🔔', label: '通知渠道' },
  { key: 'night', icon: '🌙', label: '夜间批处理' },
]

// 常用 emoji 头像选择
const AVATAR_OPTIONS = ['🐹', '🐱', '🐶', '🦊', '🐼', '🐨', '🤖', '👨‍💼', '👩‍💼', '🧙', '🐱‍👤', '🦉']

/** 左滑露出的「编辑 / 删除」操作区（与账目/物品列表保持一致） */
function SwipeEditDeleteActions({
  close,
  onEdit,
  onDelete,
}: {
  close: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <>
      <button
        type="button"
        onClick={() => { close(); onEdit() }}
        className="flex-1 flex flex-col items-center justify-center gap-1 bg-orange-500 text-white active:bg-orange-600 text-xs font-medium"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
        </svg>
        编辑
      </button>
      <button
        type="button"
        onClick={() => { close(); onDelete() }}
        className="flex-1 flex flex-col items-center justify-center gap-1 bg-red-500 text-white active:bg-red-600 text-xs font-medium"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M1 7h22M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3" />
        </svg>
        删除
      </button>
    </>
  )
}

/**
 * 统一开关按钮：圆点用显式 left-0.5 定位，避免 button 默认 text-align:center
 * 让 left:auto 的绝对定位元素起点偏右，导致开启时圆点跑出胶囊。
 * 48px 轨道 - 20px 圆点 - 2px*2 边距 = 24px 位移，两端留白对称。
 */
function Switch({
  checked,
  onChange,
  disabled = false,
  label,
}: {
  checked: boolean
  onChange: () => void
  disabled?: boolean
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={label}
      onClick={onChange}
      disabled={disabled}
      className={`relative shrink-0 w-12 h-6 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-orange-300 disabled:opacity-50 ${
        checked ? 'bg-orange-500' : 'bg-gray-300'
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-0'
        }`}
      />
    </button>
  )
}

export default function Settings({ onClose, onAgentChange }: SettingsProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>('llm')
  const [providers, setProviders] = useState<Record<string, ProviderPreset>>({})
  const [llmConfigs, setLLMConfigs] = useState<LLMConfig[]>([])
  const [agentConfigs, setAgentConfigs] = useState<AgentConfig[]>([])
  const [loading, setLoading] = useState(true)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [p, llms, agents] = await Promise.all([
        getProviders(),
        listLLMConfigs(),
        listAgentConfigs(),
      ])
      setProviders(p)
      setLLMConfigs(llms)
      setAgentConfigs(agents)
    } catch (e) {
      console.error('加载配置失败:', e)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  return (
    <Modal
      onClose={onClose}
      overlayClassName="bg-black/40"
      padded={false}
      className="hh-settings-panel flex flex-col overflow-hidden"
    >
      {/* 标题栏 */}
      <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-gray-100 shrink-0">
        <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
          <img src="/hamsters/logo.png" alt="logo" className="w-7 h-7 rounded-full object-cover ring-2 ring-orange-200" />
          设置
        </h2>
        <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors p-1 -mr-1">
          <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Tab 切换：手机端图标在上/文字在下五列平铺，桌面端单行横排 */}
      <div className="flex border-b border-gray-100 overflow-x-auto overscroll-contain chat-scrollbar shrink-0">
        {SETTINGS_TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 shrink-0 flex-1 min-w-[64px] px-1 sm:px-5 py-2.5 sm:py-3 text-[11px] sm:text-sm font-medium leading-none whitespace-nowrap transition-colors ${
              activeTab === tab.key
                ? 'text-orange-500 border-b-2 border-orange-500 bg-orange-50/50'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <span className="text-base sm:text-sm leading-none">{tab.icon}</span>
            <span className="leading-none">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* 内容区 */}
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain chat-scrollbar">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="w-8 h-8 border-2 border-orange-300 border-t-orange-500 rounded-full animate-spin" />
          </div>
        ) : activeTab === 'llm' ? (
          <LLMConfigTab
            providers={providers}
            configs={llmConfigs}
            onRefresh={loadData}
          />
        ) : activeTab === 'agent' ? (
          <AgentConfigTab
            configs={agentConfigs}
            llmConfigs={llmConfigs}
            onRefresh={loadData}
            onAgentChange={onAgentChange}
          />
        ) : activeTab === 'models' ? (
          <AgentModelTab />
        ) : activeTab === 'notify' ? (
          <NotifyChannelTab />
        ) : (
          <NightBatchTab />
        )}
      </div>
    </Modal>
  )
}

// ============================================================
// LLM 模型配置 Tab
// ============================================================

interface LLMConfigTabProps {
  providers: Record<string, ProviderPreset>
  configs: LLMConfig[]
  onRefresh: () => void
}

function LLMConfigTab({ providers, configs, onRefresh }: LLMConfigTabProps) {
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<LLMConfig | null>(null)
  const [form, setForm] = useState({
    name: '',
    provider: 'openai',
    api_key: '',
    base_url: '',
    model_name: '',
    temperature: 0.7,
    max_tokens: 4096,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  // 当选择供应商时，自动填充默认值
  const handleProviderChange = (provider: string) => {
    const preset = providers[provider]
    if (preset) {
      setForm({
        ...form,
        provider,
        base_url: preset.default_base_url,
        model_name: preset.default_model,
      })
    } else {
      setForm({ ...form, provider })
    }
  }

  const startEdit = (config: LLMConfig) => {
    setEditing(config)
    setForm({
      name: config.name,
      provider: config.provider,
      api_key: config.api_key,
      base_url: config.base_url || '',
      model_name: config.model_name,
      temperature: config.temperature,
      max_tokens: config.max_tokens,
    })
    setShowForm(true)
  }

  const startCreate = () => {
    setEditing(null)
    const preset = providers['openai']
    setForm({
      name: '',
      provider: 'openai',
      api_key: '',
      base_url: preset?.default_base_url || '',
      model_name: preset?.default_model || '',
      temperature: 0.7,
      max_tokens: 4096,
    })
    setShowForm(true)
    setError('')
  }

  const handleSave = async () => {
    setSaving(true)
    setError('')
    try {
      const data = { ...form, is_active: false }
      if (editing) {
        await updateLLMConfig(editing.id, data)
      } else {
        await createLLMConfig(data)
      }
      setShowForm(false)
      setEditing(null)
      onRefresh()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  const handleActivate = async (id: number) => {
    try {
      await activateLLMConfig(id)
      onRefresh()
    } catch (e) {
      console.error(e)
    }
  }

  const handleDelete = async (id: number) => {
    if (!confirm('确定删除此配置？')) return
    try {
      await deleteLLMConfig(id)
      onRefresh()
    } catch (e) {
      console.error(e)
    }
  }

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-5">
      {/* 顶部操作栏 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-sm text-gray-500 leading-relaxed">
          配置大语言模型供应商，支持多种供应商切换
        </p>
        {!showForm && (
          <button
            onClick={startCreate}
            className="w-full sm:w-auto shrink-0 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-sm rounded-lg font-medium transition-colors"
          >
            + 添加配置
          </button>
        )}
      </div>

      {/* 表单 */}
      {showForm && (
        <div className="bg-gray-50 rounded-xl p-4 sm:p-5 space-y-4 border border-gray-200">
          <h3 className="font-semibold text-gray-700 text-sm">
            {editing ? '编辑配置' : '新增配置'}
          </h3>

          {/* 供应商选择 */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">供应商</label>
            <select
              value={form.provider}
              onChange={(e) => handleProviderChange(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-300 focus:outline-none bg-white"
            >
              {Object.entries(providers).map(([key, p]) => (
                <option key={key} value={key}>
                  {p.label} — {p.description}
                </option>
              ))}
            </select>
          </div>

          {/* 配置名称 */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">配置名称</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="如：我的 GPT-4o"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-300 focus:outline-none"
            />
          </div>

          {/* API Key */}
          {providers[form.provider]?.needs_api_key !== false && (
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1.5">API Key</label>
              <input
                type="password"
                value={form.api_key}
                onChange={(e) => setForm({ ...form, api_key: e.target.value })}
                placeholder="sk-..."
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-300 focus:outline-none"
              />
            </div>
          )}

          {/* Base URL */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">Base URL</label>
            <input
              type="text"
              value={form.base_url}
              onChange={(e) => setForm({ ...form, base_url: e.target.value })}
              placeholder="https://api.openai.com/v1"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-300 focus:outline-none"
            />
            <p className="text-xs text-gray-400 mt-1">留空则使用供应商默认地址</p>
          </div>

          {/* 模型名称 */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">模型名称</label>
            <input
              type="text"
              value={form.model_name}
              onChange={(e) => setForm({ ...form, model_name: e.target.value })}
              placeholder="gpt-4o-mini"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-300 focus:outline-none"
            />
          </div>

          {/* 温度和 Max Tokens */}
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1.5">
                温度 ({form.temperature})
              </label>
              <input
                type="range"
                min="0"
                max="2"
                step="0.1"
                value={form.temperature}
                onChange={(e) => setForm({ ...form, temperature: parseFloat(e.target.value) })}
                className="w-full accent-orange-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1.5">Max Tokens</label>
              <input
                type="number"
                value={form.max_tokens}
                onChange={(e) => setForm({ ...form, max_tokens: parseInt(e.target.value) || 4096 })}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-300 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="text-sm text-red-500 bg-red-50 rounded-lg px-3 py-2">{error}</div>
          )}

          {/* 表单操作按钮 */}
          <div className="flex gap-2 justify-end">
            <button
              onClick={() => { setShowForm(false); setEditing(null); setError('') }}
              className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
            >
              取消
            </button>
            <button
              onClick={handleSave}
              disabled={saving || !form.name || !form.model_name}
              className="px-4 py-2 text-sm bg-orange-500 hover:bg-orange-600 text-white rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {saving ? '保存中...' : '保存'}
            </button>
          </div>
        </div>
      )}

      {/* 配置列表：手机端左滑露出编辑/删除，桌面端直接显示 */}
      <div className="space-y-2">
        {configs.length === 0 && !showForm ? (
          <div className="text-center py-12 text-gray-400">
            <img src="/hamsters/chat.png" alt="" className="w-20 h-20 rounded-2xl object-cover mx-auto mb-3 opacity-80" />
            <p className="text-sm">还没有配置任何模型，点击「添加配置」开始</p>
          </div>
        ) : (
          <>
            {configs.length > 0 && (
              <p className="text-[11px] text-gray-400 sm:hidden px-1">左滑条目可编辑或删除</p>
            )}
            {configs.map((config) => (
              <SwipeRow
                key={config.id}
                actionsWidth={140}
                contentClassName={config.is_active ? 'bg-orange-50' : 'bg-white'}
                actions={(close) => (
                  <div className="flex w-full sm:hidden">
                    <SwipeEditDeleteActions
                      close={close}
                      onEdit={() => startEdit(config)}
                      onDelete={() => handleDelete(config.id)}
                    />
                  </div>
                )}
                className={`rounded-xl border transition-colors ${
                  config.is_active ? 'border-orange-300' : 'border-gray-200'
                }`}
              >
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <span className="text-xl shrink-0">
                      {config.provider === 'anthropic' ? '🧠' :
                       config.provider === 'ollama' ? '🖥️' :
                       config.provider === 'deepseek' ? '🔍' :
                       config.provider === 'zhipu' ? '🌟' : '🤖'}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-gray-800 truncate">{config.name}</span>
                        {config.is_active && (
                          <span className="text-xs px-2 py-0.5 bg-orange-500 text-white rounded-full whitespace-nowrap shrink-0">
                            已激活
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 break-words">
                        {providers[config.provider]?.label || config.provider} · {config.model_name}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!config.is_active && (
                      <button
                        onClick={() => handleActivate(config.id)}
                        className="px-3 py-1.5 text-xs text-orange-600 hover:bg-orange-100 rounded-lg whitespace-nowrap transition-colors"
                      >
                        激活
                      </button>
                    )}
                    <div className="hidden sm:flex items-center gap-1">
                      <button
                        onClick={() => startEdit(config)}
                        className="px-3 py-1.5 text-xs text-blue-600 hover:bg-blue-100 rounded-lg whitespace-nowrap transition-colors"
                      >
                        编辑
                      </button>
                      <button
                        onClick={() => handleDelete(config.id)}
                        className="px-3 py-1.5 text-xs text-red-500 hover:bg-red-50 rounded-lg whitespace-nowrap transition-colors"
                      >
                        删除
                      </button>
                    </div>
                  </div>
                </div>
              </SwipeRow>
            ))}
          </>
        )}
      </div>
    </div>
  )
}

// ============================================================
// Agent 人设配置 Tab
// ============================================================

interface AgentConfigTabProps {
  configs: AgentConfig[]
  llmConfigs: LLMConfig[]
  onRefresh: () => void
  onAgentChange?: (agent: AgentConfig) => void
}

function AgentConfigTab({ configs, llmConfigs, onRefresh, onAgentChange }: AgentConfigTabProps) {
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<AgentConfig | null>(null)
  const [form, setForm] = useState({
    name: '',
    avatar: '🐹',
    personality: '',
    system_prompt: '',
    llm_config_id: null as number | null,
    temperature: 0.7,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const startEdit = (config: AgentConfig) => {
    setEditing(config)
    setForm({
      name: config.name,
      avatar: config.avatar,
      personality: config.personality,
      system_prompt: config.system_prompt || '',
      llm_config_id: config.llm_config_id,
      temperature: config.temperature,
    })
    setShowForm(true)
    setError('')
  }

  const startCreate = () => {
    setEditing(null)
    setForm({
      name: '',
      avatar: '🐹',
      personality: '',
      system_prompt: '',
      llm_config_id: null,
      temperature: 0.7,
    })
    setShowForm(true)
    setError('')
  }

  const handleSave = async () => {
    setSaving(true)
    setError('')
    try {
      const data = {
        ...form,
        system_prompt: form.system_prompt || null,
        is_active: false,
      }
      if (editing) {
        await updateAgentConfig(editing.id, data)
      } else {
        await createAgentConfig(data)
      }
      setShowForm(false)
      setEditing(null)
      onRefresh()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }

  const handleActivate = async (id: number) => {
    try {
      await activateAgentConfig(id)
      onRefresh()
      // 通知父组件更新
      const active = await getActiveAgent()
      if (active && onAgentChange) {
        onAgentChange(active)
      }
    } catch (e) {
      console.error(e)
    }
  }

  const handleDelete = async (id: number) => {
    if (!confirm('确定删除此 Agent 人设？')) return
    try {
      await deleteAgentConfig(id)
      onRefresh()
    } catch (e) {
      console.error(e)
    }
  }

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-5">
      {/* 顶部操作栏 */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-sm text-gray-500 leading-relaxed">
          配置 Agent 的名字、头像、性格和人设
        </p>
        {!showForm && (
          <button
            onClick={startCreate}
            className="w-full sm:w-auto shrink-0 px-4 py-2 bg-orange-500 hover:bg-orange-600 text-white text-sm rounded-lg font-medium transition-colors"
          >
            + 添加人设
          </button>
        )}
      </div>

      {/* 表单 */}
      {showForm && (
        <div className="bg-gray-50 rounded-xl p-4 sm:p-5 space-y-4 border border-gray-200">
          <h3 className="font-semibold text-gray-700 text-sm">
            {editing ? '编辑人设' : '新增人设'}
          </h3>

          {/* 名字 */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">Agent 名字</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="如：仓鼠管家"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-300 focus:outline-none"
            />
          </div>

          {/* 头像选择 */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">头像</label>
            <div className="flex gap-2 flex-wrap">
              {AVATAR_OPTIONS.map((emoji) => (
                <button
                  key={emoji}
                  onClick={() => setForm({ ...form, avatar: emoji })}
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-xl transition-all ${
                    form.avatar === emoji
                      ? 'bg-orange-200 ring-2 ring-orange-400 scale-110'
                      : 'bg-gray-100 hover:bg-gray-200'
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          {/* 性格描述 */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">性格描述</label>
            <textarea
              value={form.personality}
              onChange={(e) => setForm({ ...form, personality: e.target.value })}
              placeholder="如：友好、简洁实用、偶尔幽默、像精明的家庭管家"
              rows={2}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-300 focus:outline-none resize-none"
            />
            <p className="text-xs text-gray-400 mt-1">描述 Agent 的说话风格和性格特征</p>
          </div>

          {/* 系统提示词 */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">
              自定义系统提示词（可选）
            </label>
            <textarea
              value={form.system_prompt}
              onChange={(e) => setForm({ ...form, system_prompt: e.target.value })}
              placeholder="留空则自动从名字和性格生成。也可填写完整的系统提示词来自定义 Agent 行为。"
              rows={4}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-300 focus:outline-none resize-none"
            />
          </div>

          {/* 关联 LLM 配置 */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">
              关联模型（可选，留空则使用默认激活模型）
            </label>
            <select
              value={form.llm_config_id ?? ''}
              onChange={(e) => setForm({ ...form, llm_config_id: e.target.value ? Number(e.target.value) : null })}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-300 focus:outline-none bg-white"
            >
              <option value="">使用默认激活模型</option>
              {llmConfigs.map((llm) => (
                <option key={llm.id} value={llm.id}>
                  {llm.name} ({llm.model_name})
                  {llm.is_active ? ' [已激活]' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* 温度 */}
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1.5">
              对话温度 ({form.temperature}) — 越高越有创意，越低越严谨
            </label>
            <input
              type="range"
              min="0"
              max="2"
              step="0.1"
              value={form.temperature}
              onChange={(e) => setForm({ ...form, temperature: parseFloat(e.target.value) })}
              className="w-full accent-orange-500"
            />
          </div>

          {error && (
            <div className="text-sm text-red-500 bg-red-50 rounded-lg px-3 py-2">{error}</div>
          )}

          {/* 表单操作按钮 */}
          <div className="flex gap-2 justify-end">
            <button
              onClick={() => { setShowForm(false); setEditing(null); setError('') }}
              className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-lg transition-colors"
            >
              取消
            </button>
            <button
              onClick={handleSave}
              disabled={saving || !form.name}
              className="px-4 py-2 text-sm bg-orange-500 hover:bg-orange-600 text-white rounded-lg font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {saving ? '保存中...' : '保存'}
            </button>
          </div>
        </div>
      )}

      {/* 配置列表：手机端左滑露出编辑/删除，桌面端直接显示 */}
      <div className="space-y-2">
        {configs.length === 0 && !showForm ? (
          <div className="text-center py-12 text-gray-400">
            <img src="/hamsters/logo.png" alt="" className="w-20 h-20 rounded-2xl object-cover mx-auto mb-3 opacity-80" />
            <p className="text-sm">还没有配置 Agent 人设，点击「添加人设」开始</p>
          </div>
        ) : (
          <>
            {configs.length > 0 && (
              <p className="text-[11px] text-gray-400 sm:hidden px-1">左滑条目可编辑或删除</p>
            )}
            {configs.map((config) => (
              <SwipeRow
                key={config.id}
                actionsWidth={140}
                contentClassName={config.is_active ? 'bg-orange-50' : 'bg-white'}
                actions={(close) => (
                  <div className="flex w-full sm:hidden">
                    <SwipeEditDeleteActions
                      close={close}
                      onEdit={() => startEdit(config)}
                      onDelete={() => handleDelete(config.id)}
                    />
                  </div>
                )}
                className={`rounded-xl border transition-colors ${
                  config.is_active ? 'border-orange-300' : 'border-gray-200'
                }`}
              >
                <div className="flex items-center justify-between gap-3 p-4">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <span className="text-2xl shrink-0">{config.avatar}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-gray-800 truncate">{config.name}</span>
                        {config.is_active && (
                          <span className="text-xs px-2 py-0.5 bg-orange-500 text-white rounded-full whitespace-nowrap shrink-0">
                            已激活
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 line-clamp-1">
                        {config.personality || '无性格描述'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!config.is_active && (
                      <button
                        onClick={() => handleActivate(config.id)}
                        className="px-3 py-1.5 text-xs text-orange-600 hover:bg-orange-100 rounded-lg whitespace-nowrap transition-colors"
                      >
                        激活
                      </button>
                    )}
                    <div className="hidden sm:flex items-center gap-1">
                      <button
                        onClick={() => startEdit(config)}
                        className="px-3 py-1.5 text-xs text-blue-600 hover:bg-blue-100 rounded-lg whitespace-nowrap transition-colors"
                      >
                        编辑
                      </button>
                      <button
                        onClick={() => handleDelete(config.id)}
                        className="px-3 py-1.5 text-xs text-red-500 hover:bg-red-50 rounded-lg whitespace-nowrap transition-colors"
                      >
                        删除
                      </button>
                    </div>
                  </div>
                </div>
              </SwipeRow>
            ))}
          </>
        )}
      </div>
    </div>
  )
}

// ============================================================
// Agent 模型绑定 Tab（主从架构：每个 Agent 可用不同模型）
// ============================================================

function AgentModelTab() {
  const [agents, setAgents] = useState<AgentModelBinding[]>([])
  const [llmConfigs, setLLMConfigs] = useState<LLMConfig[]>([])
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [error, setError] = useState('')

  const loadBindings = useCallback(async () => {
    try {
      const data = await getAgentModelBindings()
      setAgents(data.agents)
      setLLMConfigs(data.llm_configs)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadBindings()
  }, [loadBindings])

  const handleChange = async (agent: AgentModelBinding, value: string) => {
    const llmConfigId = value ? Number(value) : null
    setSavingKey(agent.agent_key)
    setError('')
    try {
      await setAgentModelBinding(agent.agent_key, llmConfigId)
      await loadBindings()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSavingKey(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-8 h-8 border-2 border-orange-300 border-t-orange-500 rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-5">
      <p className="text-sm text-gray-500 leading-relaxed">
        为主 Agent 与各子 Agent 分别指定模型。子 Agent 未绑定时自动跟随主 Agent 的模型，
        修改后立即生效（例如：主 Agent 用强模型做编排，子 Agent 用轻量模型省钱提效）。
      </p>

      {error && (
        <div className="text-sm text-red-500 bg-red-50 rounded-lg px-3 py-2">{error}</div>
      )}

      <div className="space-y-3">
        {agents.map((agent) => (
          <div
            key={agent.agent_key}
            className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border border-gray-200 bg-white"
          >
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-800">{agent.label}</p>
              <p className="text-xs text-gray-500 mt-0.5 break-words">
                当前生效：
                {agent.effective_config_name
                  ? `${agent.effective_config_name} (${agent.effective_model})`
                  : '⚠️ 未配置任何模型'}
                {!agent.is_master && !agent.llm_config_id && ' · 跟随主 Agent'}
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-56 shrink-0">
              <select
                value={agent.llm_config_id ?? ''}
                disabled={savingKey === agent.agent_key || llmConfigs.length === 0}
                onChange={(e) => handleChange(agent, e.target.value)}
                className="w-full min-w-0 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-300 focus:outline-none bg-white disabled:opacity-60"
              >
                <option value="">
                  {agent.is_master ? '使用默认激活模型' : '跟随主 Agent'}
                </option>
                {llmConfigs.map((llm) => (
                  <option key={llm.id} value={llm.id}>
                    {llm.name} ({llm.model_name})
                    {llm.is_active ? ' [已激活]' : ''}
                  </option>
                ))}
              </select>
              {savingKey === agent.agent_key && (
                <div className="w-4 h-4 border-2 border-orange-300 border-t-orange-500 rounded-full animate-spin shrink-0" />
              )}
            </div>
          </div>
        ))}
      </div>

      {llmConfigs.length === 0 && (
        <div className="text-sm text-amber-600 bg-amber-50 rounded-lg px-3 py-2">
          还没有可用的模型配置，请先在「模型配置」中添加并激活一个模型。
        </div>
      )}
    </div>
  )
}

// ============================================================
// 夜间批处理 Tab
// ============================================================

function NightBatchTab() {
  const [settings, setSettings] = useState<DeferredSettings | null>(null)
  const [enabled, setEnabled] = useState(true)
  const [hour, setHour] = useState(23)
  const [minute, setMinute] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [running, setRunning] = useState(false)
  const [message, setMessage] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const s = await getDeferredSettings()
      setSettings(s)
      setEnabled(s.enabled)
      setHour(s.hour)
      setMinute(s.minute)
    } catch (e: any) {
      setMessage(e.message || '加载设置失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const handleSave = async () => {
    setSaving(true)
    setMessage('')
    try {
      const s = await updateDeferredSettings({ enabled, hour, minute })
      setSettings(s)
      setMessage('设置已保存，定时任务已同步更新')
    } catch (e: any) {
      setMessage(e.message || '保存失败')
    } finally {
      setSaving(false)
    }
  }

  const handleRunNow = async () => {
    setRunning(true)
    setMessage('')
    try {
      const r = await runDeferredNow()
      setMessage(`执行完成：共 ${r.total} 条，成功 ${r.succeeded}，失败/待重试 ${r.failed}`)
    } catch (e: any) {
      setMessage(e.message || '执行失败')
    } finally {
      setRunning(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-8 h-8 border-2 border-orange-300 border-t-orange-500 rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-5">
      <div className="bg-indigo-50 border border-indigo-100 rounded-xl px-4 py-3">
        <p className="text-sm text-indigo-800 font-medium">🌙 夜间批量执行</p>
        <p className="text-xs text-indigo-600 mt-1 leading-relaxed">
          在对话输入框勾选「夜间执行」的消息不会即时处理，而是排入队列，
          到点后统一执行整条对话链路（派发、记账/库存、回复、记忆）。
          晚间集中跑，白天不占用模型。当前下次执行：{settings?.next_run_text || '—'}。
        </p>
      </div>

      {/* 开关 */}
      <div className="flex items-center justify-between gap-4 p-4 rounded-xl border border-gray-200 bg-white">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-800">启用定时任务</p>
          <p className="text-xs text-gray-500 mt-0.5 leading-relaxed">关闭后不再自动执行，但手动执行与入队仍可用</p>
        </div>
        <Switch
          checked={enabled}
          onChange={() => setEnabled(!enabled)}
          label="启用定时任务"
        />
      </div>

      {/* 时间 */}
      <div className="p-4 rounded-xl border border-gray-200 bg-white space-y-3">
        <p className="text-sm font-medium text-gray-800">执行时间（北京时间）</p>
        <div className="flex items-center gap-3">
          <div className="flex-1">
            <label className="block text-xs text-gray-500 mb-1">小时</label>
            <select
              value={hour}
              onChange={(e) => setHour(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-orange-300 focus:outline-none"
            >
              {Array.from({ length: 24 }, (_, i) => (
                <option key={i} value={i}>{String(i).padStart(2, '0')} 时</option>
              ))}
            </select>
          </div>
          <div className="flex-1">
            <label className="block text-xs text-gray-500 mb-1">分钟</label>
            <select
              value={minute}
              onChange={(e) => setMinute(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg bg-white focus:ring-2 focus:ring-orange-300 focus:outline-none"
            >
              {[0, 15, 30, 45].map((m) => (
                <option key={m} value={m}>{String(m).padStart(2, '0')} 分</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {message && (
        <div className="text-sm text-indigo-600 bg-indigo-50 rounded-lg px-3 py-2 leading-relaxed">{message}</div>
      )}

      <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
        <button
          onClick={handleRunNow}
          disabled={running}
          className="w-full sm:w-auto px-4 py-2 text-sm text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors disabled:opacity-50"
        >
          {running ? '执行中...' : '立即执行一轮'}
        </button>
        <button
          onClick={handleSave}
          disabled={saving}
          className="w-full sm:w-auto px-4 py-2 text-sm bg-orange-500 hover:bg-orange-600 text-white rounded-lg font-medium disabled:opacity-50 transition-colors"
        >
          {saving ? '保存中...' : '保存设置'}
        </button>
      </div>
    </div>
  )
}

// ============================================================
// 通知渠道 Tab（Bark / 控制台日志，同一时间最多启用一个）
// ============================================================

const NOTIFY_CHANNEL_TYPES: {
  type: string
  icon: string
  label: string
  desc: string
}[] = [
  { type: 'bark', icon: '📱', label: 'Bark 推送', desc: 'iOS 安装 Bark App 后，把设备密钥填进来即可收到推送' },
  { type: 'console', icon: '🖥️', label: '控制台日志', desc: '通知只写入后端日志，适合本地调试，无需额外参数' },
]

function NotifyChannelTab() {
  const [channels, setChannels] = useState<NotifyChannel[]>([])
  const [barkForm, setBarkForm] = useState({ device_key: '', server: '' })
  const [showKey, setShowKey] = useState(false)
  const [loading, setLoading] = useState(true)
  const [savingType, setSavingType] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState<'ok' | 'error'>('ok')
  const initialized = useRef(false)

  const load = useCallback(async () => {
    try {
      const list = await listNotifyChannels()
      setChannels(list)
      if (!initialized.current) {
        const bark = list.find((c) => c.type === 'bark')
        if (bark) {
          setBarkForm({
            device_key: bark.config?.device_key || '',
            server: bark.config?.server || '',
          })
        }
        initialized.current = true
      }
    } catch (e: any) {
      setMessage(e.message || '加载通知渠道失败')
      setMessageType('error')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const buildConfig = (type: string) => {
    if (type === 'bark') {
      return {
        device_key: barkForm.device_key.trim(),
        server: barkForm.server.trim(),
      }
    }
    return {}
  }

  const saveChannel = async (type: string, nextEnabled: boolean): Promise<boolean> => {
    setMessage('')
    if (nextEnabled && type === 'bark' && !barkForm.device_key.trim()) {
      setMessage('启用 Bark 前请先填写设备密钥 device_key')
      setMessageType('error')
      return false
    }
    setSavingType(type)
    try {
      // 后端同一时间最多启用一个渠道，先关闭其他已启用的渠道
      if (nextEnabled) {
        for (const c of channels) {
          if (c.type !== type && c.enabled) {
            await saveNotifyChannel({
              type: c.type,
              name: c.name,
              config: c.config || {},
              enabled: false,
            })
          }
        }
      }
      const def = NOTIFY_CHANNEL_TYPES.find((d) => d.type === type)
      await saveNotifyChannel({
        type,
        name: def?.label || type,
        config: buildConfig(type),
        enabled: nextEnabled,
      })
      await load()
      return true
    } catch (e: any) {
      setMessage(e.message || '保存失败')
      setMessageType('error')
      return false
    } finally {
      setSavingType(null)
    }
  }

  const handleToggle = async (type: string, nextEnabled: boolean) => {
    const ok = await saveChannel(type, nextEnabled)
    if (ok) {
      const def = NOTIFY_CHANNEL_TYPES.find((d) => d.type === type)
      setMessage(nextEnabled ? `已启用「${def?.label || type}」` : `已关闭「${def?.label || type}」`)
      setMessageType('ok')
    }
  }

  const handleSaveBark = async () => {
    const current = channels.find((c) => c.type === 'bark')
    const ok = await saveChannel('bark', current?.enabled ?? false)
    if (ok) {
      setMessage('Bark 配置已保存')
      setMessageType('ok')
    }
  }

  const handleTest = async () => {
    setTesting(true)
    setMessage('')
    try {
      const r = await sendTestNotification()
      setMessage(r.message)
      setMessageType(r.ok ? 'ok' : 'error')
    } catch (e: any) {
      setMessage(e.message || '测试发送失败')
      setMessageType('error')
    } finally {
      setTesting(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="w-8 h-8 border-2 border-orange-300 border-t-orange-500 rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-6 space-y-4 sm:space-y-5">
      <div className="bg-orange-50 border border-orange-100 rounded-xl px-4 py-3">
        <p className="text-sm text-orange-800 font-medium">🔔 通知渠道</p>
        <p className="text-xs text-orange-700 mt-1 leading-relaxed">
          每日简报与事件提醒会通过这里推送。同一时间只启用一个渠道，修改后可用「发送测试通知」验证。
        </p>
      </div>

      {NOTIFY_CHANNEL_TYPES.map((def) => {
        const channel = channels.find((c) => c.type === def.type)
        const enabled = channel?.enabled ?? false
        const saving = savingType === def.type
        return (
          <div
            key={def.type}
            className={`p-4 rounded-xl border transition-colors ${
              enabled ? 'border-orange-300 bg-orange-50/40' : 'border-gray-200 bg-white'
            }`}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <span className="text-xl shrink-0">{def.icon}</span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-medium text-gray-800">{def.label}</p>
                    {enabled && (
                      <span className="text-xs px-2 py-0.5 bg-orange-500 text-white rounded-full">
                        已启用
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-gray-500 mt-1 leading-relaxed">{def.desc}</p>
                </div>
              </div>
              <Switch
                checked={enabled}
                onChange={() => handleToggle(def.type, !enabled)}
                disabled={saving}
                label={enabled ? `关闭${def.label}` : `启用${def.label}`}
              />
            </div>

            {def.type === 'bark' && (
              <div className="mt-4 pt-4 border-t border-gray-100 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1.5">
                    设备密钥 device_key
                  </label>
                  <div className="flex gap-2">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={barkForm.device_key}
                      onChange={(e) => setBarkForm({ ...barkForm, device_key: e.target.value })}
                      placeholder="在 Bark App 中复制的 device_key"
                      className="flex-1 min-w-0 px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-300 focus:outline-none bg-white"
                    />
                    <button
                      onClick={() => setShowKey(!showKey)}
                      className="shrink-0 px-3 text-xs text-gray-500 hover:bg-gray-100 rounded-lg"
                    >
                      {showKey ? '隐藏' : '显示'}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1.5">
                    推送服务器（可选）
                  </label>
                  <input
                    type="text"
                    value={barkForm.server}
                    onChange={(e) => setBarkForm({ ...barkForm, server: e.target.value })}
                    placeholder="默认 https://api.day.app，自建服务可填写自己的地址"
                    className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-300 focus:outline-none bg-white"
                  />
                </div>
                <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 pt-1">
                  <p className="text-xs text-gray-400 leading-relaxed">
                    开启开关会立即保存并启用；改完参数点「保存参数」生效。
                  </p>
                  <button
                    onClick={handleSaveBark}
                    disabled={saving}
                    className="w-full sm:w-auto shrink-0 px-4 py-2 text-sm bg-orange-500 hover:bg-orange-600 text-white rounded-lg font-medium disabled:opacity-50 transition-colors"
                  >
                    {saving ? '保存中...' : '保存参数'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      })}

      {message && (
        <div className={`text-sm rounded-lg px-3 py-2 leading-relaxed ${
          messageType === 'ok'
            ? 'text-green-700 bg-green-50'
            : 'text-red-500 bg-red-50'
        }`}>
          {message}
        </div>
      )}

      <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
        <button
          onClick={handleTest}
          disabled={testing}
          className="w-full sm:w-auto px-4 py-2 text-sm text-orange-600 hover:bg-orange-50 rounded-lg transition-colors disabled:opacity-50"
        >
          {testing ? '发送中...' : '发送测试通知'}
        </button>
      </div>
    </div>
  )
}
