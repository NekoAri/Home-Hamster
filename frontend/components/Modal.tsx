'use client'

import { useEffect, useRef, type ReactNode } from 'react'

interface ModalProps {
  onClose: () => void
  children: ReactNode
  className?: string
  overlayClassName?: string
  /** 是否使用默认内边距（p-6），全屏分栏弹窗可关闭后自行控制 */
  padded?: boolean
}

const INPUT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT'])

/**
 * 键盘安全的弹窗容器。
 *
 * - 高度跟随 visualViewport 写入的 --app-height（而非整屏 100dvh），
 *   键盘弹出后弹窗自动收缩到可视区域内。
 * - 聚焦输入框或键盘动画引起可视高度变化时，把当前输入框滚到弹窗中部，
 *   避免被 iOS 键盘及其上方候选词工具条遮住。
 */
export default function Modal({
  onClose,
  children,
  className = '',
  overlayClassName = '',
  padded = true,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const scrollActiveIntoView = () => {
      const panel = panelRef.current
      const el = document.activeElement
      if (!panel || !(el instanceof HTMLElement) || !panel.contains(el)) return
      if (!INPUT_TAGS.has(el.tagName)) return
      el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }

    let focusTimer: ReturnType<typeof setTimeout> | undefined
    const onFocusIn = (e: FocusEvent) => {
      if (e.target instanceof HTMLElement && INPUT_TAGS.has(e.target.tagName)) {
        // 等键盘弹出动画基本结束后再滚，避免滚动位置被系统复位
        clearTimeout(focusTimer)
        focusTimer = setTimeout(scrollActiveIntoView, 280)
      }
    }

    let resizeTimer: ReturnType<typeof setTimeout> | undefined
    const onResize = () => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(scrollActiveIntoView, 120)
    }

    const panel = panelRef.current
    const vv = window.visualViewport
    panel?.addEventListener('focusin', onFocusIn)
    vv?.addEventListener('resize', onResize)
    return () => {
      clearTimeout(focusTimer)
      clearTimeout(resizeTimer)
      panel?.removeEventListener('focusin', onFocusIn)
      vv?.removeEventListener('resize', onResize)
    }
  }, [])

  return (
    <div
      className={`hh-modal-overlay z-50 bg-black/30 backdrop-blur-sm ${overlayClassName}`}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        className={`hh-modal-panel bg-white rounded-2xl shadow-xl w-full max-w-md mx-4 ${padded ? 'p-6' : ''} ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  )
}
