'use client'

import { useState, type ReactNode } from 'react'

interface FilterBarProps {
  /** 当前生效的筛选条件数量 */
  activeCount: number
  /** 重置筛选 */
  onReset: () => void
  /** 展开后显示的筛选控件 */
  children: ReactNode
  /** 常驻右侧的操作按钮（如新增） */
  action?: ReactNode
}

/**
 * 默认折叠的筛选栏：点击「筛选」展开条件，有生效条件时显示角标并支持一键清除。
 */
export default function FilterBar({ activeCount, onReset, children, action }: FilterBarProps) {
  const [open, setOpen] = useState(false)

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm">
      <div className="flex items-center gap-2 p-3 sm:p-4">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={`h-9 px-3 rounded-lg text-sm font-medium flex items-center gap-1.5 transition-colors ${
            open || activeCount > 0
              ? 'bg-orange-50 text-orange-600 border border-orange-200'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
          </svg>
          <span>筛选</span>
          {activeCount > 0 && (
            <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-orange-500 text-white text-xs flex items-center justify-center">
              {activeCount}
            </span>
          )}
          <svg
            className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {activeCount > 0 && !open && (
          <button
            type="button"
            onClick={onReset}
            className="h-9 px-3 rounded-lg text-sm text-gray-500 hover:text-orange-600 hover:bg-orange-50 transition-colors"
          >
            清除筛选
          </button>
        )}

        {action && <div className="ml-auto">{action}</div>}
      </div>

      {open && (
        <div className="px-4 pb-4 border-t border-gray-100">
          <div className="flex flex-wrap gap-3 items-end pt-3">
            {children}
            <button
              type="button"
              onClick={onReset}
              className="h-9 px-3 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 text-sm transition-colors"
            >
              重置
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
