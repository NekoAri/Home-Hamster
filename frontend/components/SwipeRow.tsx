'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

interface SwipeRowProps {
  children: ReactNode
  /** 右侧操作按钮，参数为收起该行的方法，执行操作前可先调用 */
  actions: (close: () => void) => ReactNode
  /** 右侧操作区宽度（px），需与 actions 按钮总宽度一致 */
  actionsWidth?: number
  /** 左侧内容区背景色（默认白色，选中态行可传自定义底色） */
  contentClassName?: string
  className?: string
}

// 同一列表里同时只展开一行
const openRowClosers = new Set<() => void>()

/**
 * 移动端左滑操作行。
 * 默认只显示内容，向左滑动后露出右侧操作按钮（编辑 / 删除）；
 * 竖向滑动仍交给页面正常滚动，不拦截。
 */
export default function SwipeRow({
  children,
  actions,
  actionsWidth = 140,
  contentClassName = 'bg-white',
  className = '',
}: SwipeRowProps) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [offset, setOffset] = useState(0)
  const [dragging, setDragging] = useState(false)
  const offsetRef = useRef(0)
  const suppressClick = useRef(false)
  const gesture = useRef({
    startX: 0,
    startY: 0,
    base: 0,
    lastX: 0,
    lastT: 0,
    vx: 0,
    locked: null as 'h' | 'v' | null,
  })

  const applyOffset = useCallback((v: number) => {
    const next = Math.max(-actionsWidth, Math.min(0, v))
    offsetRef.current = next
    setOffset(next)
  }, [actionsWidth])

  const closeRow = useCallback(() => {
    applyOffset(0)
  }, [applyOffset])

  const openRow = useCallback(() => {
    openRowClosers.forEach((fn) => {
      if (fn !== closeRow) fn()
    })
    applyOffset(-actionsWidth)
  }, [actionsWidth, closeRow])

  useEffect(() => {
    openRowClosers.add(closeRow)
    return () => {
      openRowClosers.delete(closeRow)
    }
  }, [closeRow])

  useEffect(() => {
    const el = rowRef.current
    if (!el) return
    const g = gesture.current

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return
      const t = e.touches[0]
      g.startX = t.clientX
      g.startY = t.clientY
      g.base = offsetRef.current
      g.lastX = t.clientX
      g.lastT = Date.now()
      g.vx = 0
      g.locked = null
    }

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return
      const t = e.touches[0]
      const dx = t.clientX - g.startX
      const dy = t.clientY - g.startY

      if (g.locked === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
        g.locked = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'h' : 'v'
        if (g.locked === 'h') setDragging(true)
      }
      if (g.locked !== 'h') return

      e.preventDefault()
      const now = Date.now()
      g.vx = (t.clientX - g.lastX) / Math.max(1, now - g.lastT)
      g.lastX = t.clientX
      g.lastT = now
      applyOffset(g.base + dx)
    }

    const onTouchEnd = () => {
      if (g.locked === 'h') {
        // 水平手势结束后浏览器可能补发 click，忽略以免刚滑开就被内容区点击收起
        suppressClick.current = true
        const threshold = actionsWidth * 0.35
        if (g.base === 0) {
          if (offsetRef.current < -threshold || g.vx < -0.35) openRow()
          else closeRow()
        } else {
          if (offsetRef.current > -actionsWidth + threshold || g.vx > 0.35) closeRow()
          else openRow()
        }
      }
      g.locked = null
      setDragging(false)
    }

    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd)
    el.addEventListener('touchcancel', onTouchEnd)
    return () => {
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [actionsWidth, applyOffset, closeRow, openRow])

  return (
    <div ref={rowRef} className={`relative overflow-hidden ${className}`}>
      <div
        className="absolute inset-y-0 right-0 flex items-stretch"
        style={{ width: actionsWidth }}
      >
        {actions(closeRow)}
      </div>
      <div
        className={`relative ${contentClassName}`}
        style={{
          transform: `translateX(${offset}px)`,
          transition: dragging ? 'none' : 'transform 0.22s ease-out',
          willChange: 'transform',
        }}
        onClick={() => {
          if (suppressClick.current) {
            suppressClick.current = false
            return
          }
          if (offsetRef.current !== 0) closeRow()
        }}
      >
        {children}
      </div>
    </div>
  )
}
