'use client'

import { useState, useEffect } from 'react'
import Chat from '@/components/Chat'
import Dashboard from '@/components/Dashboard'
import Settings from '@/components/Settings'
import { getActiveAgent, type AgentConfig } from '@/lib/api'

type Mode = 'agent' | 'normal'

/**
 * HomeHamster 主页面
 *
 * 核心特性：双模式切换
 * - Agent 模式：通过对话与 AI 助手交互，支持自然语言记账、查库存等
 * - 普通模式：直接通过表格/表单操作账目、物品、类别数据，无需对话
 *
 * 模式状态保存在 localStorage 中，刷新后保持上次选择
 */
export default function Home() {
  // 初始模式固定为 'agent'，避免 SSR/CSR 不一致导致 hydration error
  const [mode, setMode] = useState<Mode>('agent')
  // 标记是否已从 localStorage 恢复模式（hydration 后才读）
  const [modeLoaded, setModeLoaded] = useState(false)

  // 设置弹窗
  const [showSettings, setShowSettings] = useState(false)
  // 添加到桌面引导
  const [showInstallHint, setShowInstallHint] = useState(false)
  const [isStandalone, setIsStandalone] = useState(false)

  useEffect(() => {
    const nav = window.navigator as Navigator & { standalone?: boolean }
    setIsStandalone(
      window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
    )
  }, [])

  // iOS Safari 弹出键盘时布局视口不缩小，100dvh 仍是整屏，系统会把整页上滚来露出输入框，
  // 导致输入区来回跳动。改用 visualViewport 的真实可视高度驱动 --app-height，
  // 并把系统自动产生的视口偏移归零。
  useEffect(() => {
    const vv = window.visualViewport
    const root = document.documentElement
    const update = () => {
      const h = vv ? vv.height : window.innerHeight
      root.style.setProperty('--app-height', `${Math.round(h)}px`)
      if (vv && vv.offsetTop > 0) {
        window.scrollTo(0, 0)
      }
    }
    update()
    if (vv) {
      vv.addEventListener('resize', update)
      vv.addEventListener('scroll', update)
    }
    window.addEventListener('orientationchange', update)
    return () => {
      if (vv) {
        vv.removeEventListener('resize', update)
        vv.removeEventListener('scroll', update)
      }
      window.removeEventListener('orientationchange', update)
    }
  }, [])
  // Agent 人设信息
  const [agentInfo, setAgentInfo] = useState<{ name: string; avatar: string }>({
    name: 'HomeHamster',
    avatar: '🐹',
  })

  // hydration 后从 localStorage 恢复上次选择的模式
  useEffect(() => {
    const saved = localStorage.getItem('hh-mode')
    if (saved === 'normal') {
      setMode('normal')
    }
    setModeLoaded(true)
  }, [])

  // 切换模式
  const handleModeSwitch = (newMode: Mode) => {
    setMode(newMode)
    if (typeof window !== 'undefined') {
      localStorage.setItem('hh-mode', newMode)
    }
  }

  // Agent 人设变更回调
  const handleAgentChange = (agent: AgentConfig) => {
    setAgentInfo({ name: agent.name, avatar: agent.avatar })
  }

  return (
    <div className="flex flex-col h-[var(--app-height,100dvh)] overflow-hidden bg-gradient-to-b from-orange-50 to-amber-50">
      {/* ===== 顶部导航栏 ===== */}
      <header className="flex items-center justify-between px-4 sm:px-6 py-3 bg-white/80 backdrop-blur-md border-b border-orange-100 shadow-sm">
        {/* 左侧：Logo + 名称 */}
        <div className="flex items-center gap-2">
          <img
            src="/hamsters/logo.png"
            alt="HomeHamster"
            className="w-8 h-8 rounded-full object-cover ring-2 ring-orange-200"
          />
          <span className="text-lg font-bold text-gray-800 hidden sm:inline">
            {agentInfo.name}
          </span>
        </div>

        {/* 中间：模式切换器 */}
        <div className="flex items-center bg-gray-100 rounded-full p-1">
          <button
            onClick={() => handleModeSwitch('agent')}
            className={`flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
              mode === 'agent'
                ? 'bg-white text-orange-600 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
            </svg>
            <span>Agent 对话</span>
          </button>
          <button
            onClick={() => handleModeSwitch('normal')}
            className={`flex items-center gap-1.5 px-3 sm:px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
              mode === 'normal'
                ? 'bg-white text-orange-600 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M4 6h16M4 10h16M4 14h16M4 18h16" />
            </svg>
            <span>数据管理</span>
          </button>
        </div>

        {/* 右侧：添加到桌面 + 设置 */}
        <div className="flex items-center gap-2">
          {!isStandalone && (
            <button
              onClick={() => setShowInstallHint(true)}
              className="w-9 h-9 rounded-full bg-orange-100 hover:bg-orange-200 flex items-center justify-center text-orange-600 transition-colors"
              title="添加到桌面"
              aria-label="添加到桌面"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
              </svg>
            </button>
          )}
          <button
            onClick={() => setShowSettings(true)}
            className="w-9 h-9 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 transition-colors"
            title="设置"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
          </button>
        </div>
      </header>

      {/* ===== 主内容区 ===== */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {!modeLoaded ? (
          <div className="flex items-center justify-center h-full">
            <div className="flex gap-1">
              <span className="inline-block w-2.5 h-2.5 bg-orange-300 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="inline-block w-2.5 h-2.5 bg-orange-300 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="inline-block w-2.5 h-2.5 bg-orange-300 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
          </div>
        ) : mode === 'agent' ? (
          <Chat embedded />
        ) : (
          <Dashboard />
        )}
      </div>

      {/* ===== 设置弹窗 ===== */}
      {showSettings && (
        <Settings
          onClose={() => setShowSettings(false)}
          onAgentChange={handleAgentChange}
        />
      )}

      {/* ===== 添加到桌面引导 ===== */}
      {showInstallHint && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowInstallHint(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl max-h-[90dvh] overflow-y-auto overscroll-contain chat-scrollbar"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-4">
              <img src="/hamsters/logo.png" alt="HomeHamster" className="w-12 h-12 rounded-2xl object-cover ring-2 ring-orange-200" />
              <div>
                <h3 className="text-base font-bold text-gray-800">添加到手机桌面</h3>
                <p className="text-xs text-gray-500">像 App 一样全屏打开，无需输入网址</p>
              </div>
            </div>
            <div className="space-y-3 text-sm text-gray-700">
              <div className="rounded-xl bg-orange-50 p-3">
                <p className="font-semibold text-orange-700 mb-1">iPhone（Safari）</p>
                <p>点击屏幕底部的「分享」图标（方框带向上箭头）→ 下滑找到「添加到主屏幕」→ 点「添加」。</p>
              </div>
              <div className="rounded-xl bg-gray-50 p-3">
                <p className="font-semibold text-gray-700 mb-1">安卓（Chrome）</p>
                <p>点击右上角「⋮」菜单 → 选择「添加到主屏幕」或「安装应用」。</p>
              </div>
            </div>
            <button
              onClick={() => setShowInstallHint(false)}
              className="mt-5 w-full py-2.5 rounded-xl bg-orange-500 text-white text-sm font-medium hover:bg-orange-600"
            >
              知道了
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
