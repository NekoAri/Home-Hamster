'use client'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  listInventory, countInventory, createInventory, updateInventory, deleteInventory,
  listCategories, listLocations, createLocation, updateLocation, deleteLocation,
  type InventoryItem, type InventoryQueryParams, type Category,
  type LocationWithStats,
} from '@/lib/api'
import { DeleteConfirm } from './AccountView'
import Modal from './Modal'
import SwipeRow from './SwipeRow'
import FilterBar from './FilterBar'

const PAGE_SIZE = 20

/**
 * 物品仓储管理视图
 *
 * 功能：
 * - 存储地点切换栏与地点维护（仿账本功能：新建/编辑/删除地点）
 * - 表格展示物品列表（名称、条码、类别、数量、位置、过期时间）
 * - 按名称、类别、存储地点、位置、条码筛选
 * - 分页
 * - 新增/编辑/删除物品（含存储地点选择与 JSONB 自定义属性编辑）
 */
export default function InventoryView() {
  // 数据
  const [items, setItems] = useState<InventoryItem[]>([])
  const [total, setTotal] = useState(0)
  const [categories, setCategories] = useState<Category[]>([])
  const [locations, setLocations] = useState<LocationWithStats[]>([])
  const [loading, setLoading] = useState(false)

  // 筛选条件
  const [filters, setFilters] = useState<InventoryQueryParams>({
    limit: PAGE_SIZE,
    offset: 0,
  })
  const [page, setPage] = useState(0)
  // 手机端下滑加载
  const [isMobile, setIsMobile] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)
  const loadMoreRef = useRef<HTMLDivElement | null>(null)
  const triggeredRef = useRef(false)

  // 弹窗状态
  const [editing, setEditing] = useState<InventoryItem | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<InventoryItem | null>(null)
  const [showLocationForm, setShowLocationForm] = useState(false)
  const [editingLocation, setEditingLocation] = useState<LocationWithStats | null>(null)
  const [showLocationManage, setShowLocationManage] = useState(false)
  const [deleteLocationTarget, setDeleteLocationTarget] = useState<LocationWithStats | null>(null)
  const [locationFormFromManage, setLocationFormFromManage] = useState(false)

  // 加载类别与存储地点列表
  const loadLocations = useCallback(async () => {
    try {
      const data = await listLocations(true)
      setLocations(data)
    } catch (err) {
      console.error('加载存储地点失败:', err)
    }
  }, [])

  useEffect(() => {
    listCategories()
      .then(setCategories)
      .catch(() => {})
    loadLocations()
  }, [loadLocations])

  // 监听视口宽度，切换手机端/桌面端时重置列表
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const sync = () => {
      setIsMobile(mq.matches)
      setPage(0)
      triggeredRef.current = false
    }
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  }, [])

  // 加载物品数据：手机端翻页追加，桌面端替换
  const loadData = useCallback(async () => {
    const append = isMobile && page > 0
    if (append) setLoadingMore(true)
    else setLoading(true)
    try {
      const params = { ...filters, offset: page * PAGE_SIZE, limit: PAGE_SIZE }
      const [data, count] = await Promise.all([
        listInventory(params),
        countInventory(params),
      ])
      setItems((prev) => (append ? [...prev, ...data] : data))
      setTotal(count.total)
      setHasMore((page + 1) * PAGE_SIZE < count.total)
    } catch (err) {
      console.error('加载物品失败:', err)
    } finally {
      setLoading(false)
      setLoadingMore(false)
      triggeredRef.current = false
    }
  }, [filters, page, isMobile, reloadKey])

  useEffect(() => {
    loadData()
  }, [loadData])

  // 手机端滚动到底部自动加载下一页
  useEffect(() => {
    if (!isMobile || !hasMore || loading || loadingMore) return
    const el = loadMoreRef.current
    if (!el) return
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting && !triggeredRef.current) {
        triggeredRef.current = true
        setPage((p) => p + 1)
      }
    }, { rootMargin: '120px 0px' })
    observer.observe(el)
    return () => observer.disconnect()
  }, [isMobile, hasMore, loading, loadingMore, page])

  // 增删改后回到第一页重新加载
  const refresh = () => {
    triggeredRef.current = false
    setPage(0)
    setReloadKey((k) => k + 1)
  }

  const handleFilterChange = (key: keyof InventoryQueryParams, value: string) => {
    setPage(0)
    const val = key === 'category_id' || key === 'location_id'
      ? (value ? parseInt(value) : undefined)
      : value
    setFilters((prev) => ({ ...prev, [key]: val || undefined }))
  }

  const activeFilterCount = [
    filters.name, filters.category_id, filters.location_id, filters.location, filters.barcode,
  ].filter(Boolean).length

  const resetFilters = () => {
    setPage(0)
    setFilters({ limit: PAGE_SIZE, offset: 0 })
  }

  const totalPages = Math.ceil(total / PAGE_SIZE) || 1

  // 获取类别名称
  const getCategoryName = (categoryId: number | null, categoryName?: string | null) => {
    if (categoryName) return categoryName
    if (!categoryId) return '未分类'
    return categories.find((c) => c.id === categoryId)?.name || '未分类'
  }

  // 获取存储地点显示文案（兼容老库纯文本 location）
  const getLocationLabel = (locationId: number | null, locationName?: string | null) => {
    if (locationId) {
      const loc = locations.find((l) => l.id === locationId)
      if (loc) return `${loc.icon} ${loc.name}`
    }
    return locationName || '未指定'
  }

  // 固定时间戳，避免 SSR/CSR 渲染时 Date.now() 不一致导致 hydration error
  const nowTs = useMemo(() => Date.now(), [])

  // 检查是否临期（30天内）
  const isExpiringSoon = (dateStr: string | null) => {
    if (!dateStr) return false
    const diff = new Date(dateStr).getTime() - nowTs
    return diff < 30 * 24 * 60 * 60 * 1000
  }
  const isExpired = (dateStr: string | null) => {
    if (!dateStr) return false
    return new Date(dateStr).getTime() < nowTs
  }

  return (
    <div className="space-y-4">
      {/* ===== 存储地点切换栏（仿账本） ===== */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {locations.map((loc) => {
          const isActive = filters.location_id === loc.id
          return (
            <button
              key={loc.id}
              onClick={() => handleFilterChange('location_id', isActive ? '' : String(loc.id))}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-all ${
                isActive
                  ? 'bg-orange-500 text-white shadow-sm'
                  : 'bg-white text-gray-600 hover:bg-orange-50 border border-gray-200'
              }`}
            >
              <span>{loc.icon}</span>
              <span>{loc.name}</span>
              {loc.is_default && (
                <span className={`text-xs ${isActive ? 'text-orange-100' : 'text-gray-400'}`}>★</span>
              )}
              <span className={`text-xs ${isActive ? 'text-orange-100' : 'text-gray-400'}`}>({loc.item_count})</span>
            </button>
          )
        })}
        <button
          onClick={() => handleFilterChange('location_id', '')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-all ${
            !filters.location_id
              ? 'bg-orange-500 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-orange-50 border border-gray-200'
          }`}
        >
          全部地点
        </button>
        <button
          onClick={() => {
            setEditingLocation(null)
            setLocationFormFromManage(false)
            setShowLocationForm(true)
          }}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm bg-white text-orange-600 hover:bg-orange-50 border border-orange-200 whitespace-nowrap transition-all"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          新建地点
        </button>
        <button
          onClick={() => setShowLocationManage(true)}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm bg-white text-gray-600 hover:bg-gray-50 border border-gray-200 whitespace-nowrap transition-all"
          title="编辑或删除存储地点"
        >
          <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          管理地点
        </button>
      </div>

      {/* ===== 筛选栏（默认折叠） ===== */}
      <FilterBar
        activeCount={activeFilterCount}
        onReset={resetFilters}
        action={
          <button
            onClick={() => { setEditing(null); setShowForm(true) }}
            className="h-9 px-4 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium transition-colors flex items-center gap-1"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            新增物品
          </button>
        }
      >
          {/* 名称搜索 */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">物品名称</label>
            <input
              type="text"
              value={filters.name || ''}
              onChange={(e) => handleFilterChange('name', e.target.value)}
              placeholder="搜索..."
              className="w-32 h-9 px-3 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
            />
          </div>

          {/* 类别筛选 */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">类别</label>
            <select
              value={filters.category_id || ''}
              onChange={(e) => handleFilterChange('category_id', e.target.value)}
              className="w-32 h-9 px-3 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
            >
              <option value="">全部</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* 位置搜索 */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">位置</label>
            <input
              type="text"
              value={filters.location || ''}
              onChange={(e) => handleFilterChange('location', e.target.value)}
              placeholder="搜索..."
              className="w-32 h-9 px-3 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
            />
          </div>

          {/* 条码搜索 */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">条码</label>
            <input
              type="text"
              value={filters.barcode || ''}
              onChange={(e) => handleFilterChange('barcode', e.target.value)}
              placeholder="搜索..."
              className="w-32 h-9 px-3 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
            />
          </div>

      </FilterBar>

      {/* ===== 数据表格 ===== */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="flex gap-1">
              <span className="inline-block w-2.5 h-2.5 bg-orange-300 rounded-full animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="inline-block w-2.5 h-2.5 bg-orange-300 rounded-full animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="inline-block w-2.5 h-2.5 bg-orange-300 rounded-full animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-gray-400">
            <img src="/hamsters/inventory.png" alt="" className="w-20 h-20 rounded-2xl object-cover mb-3 opacity-80" />
            <p className="text-sm">暂无物品记录</p>
          </div>
        ) : (
          <>
            {/* 桌面端表格 */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50 text-gray-500 text-xs">
                    <th className="px-4 py-3 text-left font-medium">名称</th>
                    <th className="px-4 py-3 text-left font-medium">类别</th>
                    <th className="px-4 py-3 text-right font-medium">数量</th>
                    <th className="px-4 py-3 text-left font-medium">位置</th>
                    <th className="px-4 py-3 text-left font-medium">过期时间</th>
                    <th className="px-4 py-3 text-center font-medium">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {items.map((item) => (
                    <tr key={item.id} className="hover:bg-orange-50/50 transition-colors">
                      <td className="px-4 py-3 text-gray-700 font-medium">
                        {item.name}
                        {item.barcode && (
                          <span className="block text-xs text-gray-400">{item.barcode}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {getCategoryName(item.category_id, (item as any).category_name)}
                      </td>
                      <td className={`px-4 py-3 text-right font-medium ${
                        item.quantity <= 5 ? 'text-red-600' : 'text-gray-700'
                      }`}>
                        {item.quantity} {item.unit}
                        {item.quantity <= 5 && <span className="text-xs"> ⚠️</span>}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {getLocationLabel(item.location_id, item.location)}
                      </td>
                      <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                        {item.expiry_date ? (
                          <span className={isExpired(item.expiry_date) ? 'text-red-600 font-medium' :
                            isExpiringSoon(item.expiry_date) ? 'text-orange-500' : ''}>
                            {new Date(item.expiry_date).toLocaleDateString('zh-CN')}
                            {isExpired(item.expiry_date) && ' ❌'}
                            {isExpiringSoon(item.expiry_date) && !isExpired(item.expiry_date) && ' ⏰'}
                          </span>
                        ) : '-'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={() => { setEditing(item); setShowForm(true) }}
                            className="text-gray-400 hover:text-orange-600 transition-colors"
                            title="编辑"
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                            </svg>
                          </button>
                          <button
                            onClick={() => setDeleteTarget(item)}
                            className="text-gray-400 hover:text-red-500 transition-colors"
                            title="删除"
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M1 7h22M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3" />
                            </svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 移动端卡片（左滑显示编辑/删除） */}
            <div className="md:hidden">
              <div className="px-4 py-1.5 text-[11px] text-gray-400 bg-gray-50/70">左滑条目可编辑或删除</div>
              <div className="divide-y divide-gray-100">
                {items.map((item) => (
                  <SwipeRow
                    key={item.id}
                    actionsWidth={140}
                    actions={(close) => (
                      <>
                        <button
                          onClick={() => { close(); setEditing(item); setShowForm(true) }}
                          className="flex-1 flex flex-col items-center justify-center gap-1 bg-orange-500 text-white active:bg-orange-600 text-xs font-medium"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                              d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                          </svg>
                          编辑
                        </button>
                        <button
                          onClick={() => { close(); setDeleteTarget(item) }}
                          className="flex-1 flex flex-col items-center justify-center gap-1 bg-red-500 text-white active:bg-red-600 text-xs font-medium"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                              d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M1 7h22M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3" />
                          </svg>
                          删除
                        </button>
                      </>
                    )}
                  >
                    <div className="p-4">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-gray-700 font-medium">{item.name}</span>
                        <span className={`font-bold ${item.quantity <= 5 ? 'text-red-600' : 'text-gray-700'}`}>
                          {item.quantity} {item.unit}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-gray-400">
                        <span>{getCategoryName(item.category_id, (item as any).category_name)}</span>
                        <span>· {getLocationLabel(item.location_id, item.location)}</span>
                      </div>
                      {item.expiry_date && (
                        <div className={`text-xs mt-1 ${
                          isExpired(item.expiry_date) ? 'text-red-500' :
                          isExpiringSoon(item.expiry_date) ? 'text-orange-500' : 'text-gray-400'
                        }`}>
                          {isExpired(item.expiry_date) ? '已过期' : '过期'}: {new Date(item.expiry_date).toLocaleDateString('zh-CN')}
                        </div>
                      )}
                    </div>
                  </SwipeRow>
                ))}
              </div>
            </div>

            {/* 手机端下滑加载状态 */}
            <div ref={loadMoreRef} className="md:hidden px-4 py-4 text-center text-xs text-gray-400">
              {loadingMore ? (
                <span className="inline-flex items-center gap-2">
                  <span className="inline-block w-3.5 h-3.5 border-2 border-orange-300 border-t-orange-500 rounded-full animate-spin" />
                  加载中...
                </span>
              ) : hasMore ? (
                <button
                  type="button"
                  onClick={() => {
                    if (!triggeredRef.current) {
                      triggeredRef.current = true
                      setPage((p) => p + 1)
                    }
                  }}
                  className="text-orange-500"
                >
                  下滑加载更多（已加载 {items.length}/{total}）
                </button>
              ) : (
                <span>共 {total} 条 · 已全部加载</span>
              )}
            </div>

            {/* 桌面端分页 */}
            <div className="hidden md:flex items-center justify-between px-4 py-3 border-t border-gray-100">
              <span className="text-xs text-gray-500">
                共 {total} 条，第 {page + 1}/{totalPages} 页
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage(Math.max(0, page - 1))}
                  disabled={page === 0}
                  className="px-3 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 disabled:opacity-40 disabled:cursor-not-allowed text-gray-600 text-sm transition-colors"
                >上一页</button>
                <button
                  onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
                  disabled={page >= totalPages - 1}
                  className="px-3 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 disabled:opacity-40 disabled:cursor-not-allowed text-gray-600 text-sm transition-colors"
                >下一页</button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ===== 新增/编辑弹窗 ===== */}
      {showForm && (
        <InventoryForm
          item={editing}
          categories={categories}
          locations={locations}
          onClose={() => setShowForm(false)}
          onSaved={() => { setShowForm(false); refresh(); loadLocations() }}
        />
      )}

      {/* ===== 存储地点新建/编辑弹窗 ===== */}
      {showLocationForm && (
        <LocationForm
          location={editingLocation}
          onClose={() => {
            setShowLocationForm(false)
            if (locationFormFromManage) {
              setLocationFormFromManage(false)
              setShowLocationManage(true)
            }
          }}
          onSaved={() => {
            setShowLocationForm(false)
            loadLocations()
            refresh()
            if (locationFormFromManage) {
              setLocationFormFromManage(false)
              setShowLocationManage(true)
            }
          }}
        />
      )}

      {/* ===== 存储地点管理弹窗 ===== */}
      {showLocationManage && (
        <LocationManage
          locations={locations}
          onClose={() => setShowLocationManage(false)}
          onCreate={() => {
            setEditingLocation(null)
            setLocationFormFromManage(true)
            setShowLocationManage(false)
            setShowLocationForm(true)
          }}
          onEdit={(loc) => {
            setEditingLocation(loc)
            setLocationFormFromManage(true)
            setShowLocationManage(false)
            setShowLocationForm(true)
          }}
          onDelete={(loc) => setDeleteLocationTarget(loc)}
        />
      )}

      {/* ===== 删除地点确认 ===== */}
      {deleteLocationTarget && (
        <DeleteConfirm
          title="删除存储地点"
          message={`确认删除「${deleteLocationTarget.icon} ${deleteLocationTarget.name}」吗？默认地点或仍有物品关联的地点无法删除。`}
          onCancel={() => setDeleteLocationTarget(null)}
          onConfirm={async () => {
            try {
              await deleteLocation(deleteLocationTarget.id)
              setDeleteLocationTarget(null)
              loadLocations()
              refresh()
            } catch (err) {
              alert('删除失败: ' + (err as Error).message)
            }
          }}
        />
      )}

      {/* ===== 删除物品确认 ===== */}
      {deleteTarget && (
        <DeleteConfirm
          title="删除物品"
          message={`确认删除「${deleteTarget.name}」(${deleteTarget.quantity} ${deleteTarget.unit})吗？`}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            try {
              await deleteInventory(deleteTarget.id)
              setDeleteTarget(null)
              refresh()
              loadLocations()
            } catch (err) {
              alert('删除失败: ' + (err as Error).message)
            }
          }}
        />
      )}
    </div>
  )
}

// ============================================================
// 物品表单弹窗
// ============================================================

function InventoryForm({
  item,
  categories,
  locations,
  onClose,
  onSaved,
}: {
  item: InventoryItem | null
  categories: Category[]
  locations: LocationWithStats[]
  onClose: () => void
  onSaved: () => void
}) {
  const isEdit = !!item
  const defaultLocation = locations.find((l) => l.is_default) || locations[0]
  // 老库物品的自由文本位置若不在地点列表中，保留为临时选项以免编辑时丢失
  const extraLocation = item?.location && !locations.some((l) => l.name === item.location)
    ? item.location
    : null
  const initialLocationId = item?.location_id
    ? String(item.location_id)
    : extraLocation
      ? '__custom__'
      : locations.find((l) => l.name === item?.location)?.id.toString()
        || (isEdit ? '' : defaultLocation?.id.toString() || '')

  const [form, setForm] = useState({
    name: item?.name || '',
    barcode: item?.barcode || '',
    category_id: item?.category_id?.toString() || '',
    quantity: item?.quantity?.toString() || '1',
    unit: item?.unit || '个',
    location_id: initialLocationId,
    expiry_date: item?.expiry_date?.slice(0, 10) || '',
    custom_attrs: item?.custom_attrs ? JSON.stringify(item.custom_attrs, null, 2) : '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const quantity = parseInt(form.quantity)
      if (isNaN(quantity) || quantity < 0) throw new Error('数量必须为非负整数')

      // 解析自定义属性 JSON
      let customAttrs: Record<string, any> | undefined
      if (form.custom_attrs.trim()) {
        try {
          customAttrs = JSON.parse(form.custom_attrs)
        } catch {
          throw new Error('自定义属性 JSON 格式错误')
        }
      }

      const data = {
        name: form.name.trim(),
        barcode: form.barcode.trim() || undefined,
        category_id: form.category_id ? parseInt(form.category_id) : undefined,
        quantity,
        unit: form.unit.trim() || '个',
        location_id: form.location_id && form.location_id !== '__custom__'
          ? parseInt(form.location_id)
          : null,
        location: form.location_id === '__custom__' ? extraLocation || undefined : undefined,
        expiry_date: form.expiry_date || undefined,
        custom_attrs: customAttrs,
      }

      if (isEdit && item) {
        await updateInventory(item.id, data)
      } else {
        await createInventory(data)
      }
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal onClose={onClose} className="max-w-md overflow-y-auto overscroll-contain chat-scrollbar">
        <h2 className="text-lg font-bold text-gray-800 mb-4">
          {isEdit ? '编辑物品' : '新增物品'}
        </h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 名称 */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">物品名称 *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
              placeholder="如：可口可乐"
            />
          </div>

          {/* 条码 + 类别 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-500 mb-1">条码</label>
              <input
                type="text"
                value={form.barcode}
                onChange={(e) => setForm({ ...form, barcode: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
                placeholder="可选"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">类别</label>
              <select
                value={form.category_id}
                onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
              >
                <option value="">未分类</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>

          {/* 数量 + 单位 */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-gray-500 mb-1">数量 *</label>
              <input
                type="number"
                min="0"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                required
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-500 mb-1">单位</label>
              <input
                type="text"
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
                placeholder="个/瓶/箱..."
              />
            </div>
          </div>

          {/* 存储地点选择 */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">存储地点</label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setForm({ ...form, location_id: '' })}
                className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm transition-colors ${
                  form.location_id === ''
                    ? 'bg-orange-500 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                不指定
              </button>
              {locations.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setForm({ ...form, location_id: String(l.id) })}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm transition-colors ${
                    form.location_id === String(l.id)
                      ? 'bg-orange-500 text-white'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <span>{l.icon}</span>
                  <span>{l.name}</span>
                  {l.is_default && <span className="text-xs opacity-70">★</span>}
                </button>
              ))}
              {extraLocation && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, location_id: '__custom__' })}
                  className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm transition-colors ${
                    form.location_id === '__custom__'
                      ? 'bg-orange-500 text-white'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  <span>📍</span>
                  <span>{extraLocation}</span>
                </button>
              )}
            </div>
          </div>

          {/* 过期时间 */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">过期时间</label>
            <input
              type="date"
              value={form.expiry_date}
              onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
            />
          </div>

          {/* 自定义属性 JSON */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">自定义属性 (JSON)</label>
            <textarea
              value={form.custom_attrs}
              onChange={(e) => setForm({ ...form, custom_attrs: e.target.value })}
              rows={3}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-orange-300 resize-none"
              placeholder='{"品牌": "可口可乐", "规格": "330ml"}'
            />
          </div>

          {error && (
            <p className="text-sm text-red-500 bg-red-50 rounded-lg px-3 py-2">{error}</p>
          )}

          {/* 操作按钮 */}
          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 text-sm font-medium transition-colors"
            >取消</button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white text-sm font-medium transition-colors"
            >{saving ? '保存中...' : isEdit ? '更新' : '添加'}</button>
          </div>
        </form>
    </Modal>
  )
}

// ============================================================
// 存储地点新建/编辑弹窗（仿账本 LedgerForm）
// ============================================================

const LOCATION_ICONS = ['🏠', '🧊', '🍳', '📦', '🗄️', '🛏️', '🚗', '📚', '🧺', '📍']
const LOCATION_COLORS = [
  { key: 'orange', hex: '#fb923c' },
  { key: 'blue', hex: '#60a5fa' },
  { key: 'purple', hex: '#c084fc' },
  { key: 'green', hex: '#4ade80' },
  { key: 'teal', hex: '#2dd4bf' },
  { key: 'red', hex: '#f87171' },
  { key: 'pink', hex: '#f472b6' },
  { key: 'indigo', hex: '#818cf8' },
  { key: 'amber', hex: '#fbbf24' },
  { key: 'gray', hex: '#9ca3af' },
]

function LocationForm({
  location,
  onClose,
  onSaved,
}: {
  location: LocationWithStats | null
  onClose: () => void
  onSaved: () => void
}) {
  const isEdit = !!location
  const [form, setForm] = useState({
    name: location?.name || '',
    icon: location?.icon || '🏠',
    color: location?.color || 'orange',
    description: location?.description || '',
    is_default: location?.is_default || false,
    sort_order: location?.sort_order ?? 99,
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      if (!form.name.trim()) {
        throw new Error('存储地点名称不能为空')
      }
      const data = {
        name: form.name.trim(),
        icon: form.icon,
        color: form.color,
        description: form.description.trim() || undefined,
        is_default: form.is_default,
        sort_order: form.sort_order,
      }
      if (isEdit && location) {
        await updateLocation(location.id, data)
      } else {
        await createLocation(data)
      }
      onSaved()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal onClose={onClose} className="max-w-md overflow-y-auto overscroll-contain chat-scrollbar">
        <h2 className="text-lg font-bold text-gray-800 mb-4">
          {isEdit ? '编辑存储地点' : '新建存储地点'}
        </h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 地点名称 */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">地点名称 *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              maxLength={100}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
              placeholder="如：冰箱、厨房柜子、储藏室"
            />
          </div>

          {/* 图标选择 */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">图标</label>
            <div className="flex flex-wrap gap-2">
              {LOCATION_ICONS.map((icon) => (
                <button
                  key={icon}
                  type="button"
                  onClick={() => setForm({ ...form, icon })}
                  className={`w-9 h-9 rounded-lg flex items-center justify-center text-lg transition-all ${
                    form.icon === icon
                      ? 'bg-orange-500 ring-2 ring-orange-300'
                      : 'bg-gray-100 hover:bg-gray-200'
                  }`}
                >
                  {icon}
                </button>
              ))}
            </div>
          </div>

          {/* 颜色选择 */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">颜色</label>
            <div className="flex flex-wrap gap-2">
              {LOCATION_COLORS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setForm({ ...form, color: c.key })}
                  style={{ backgroundColor: c.hex }}
                  className={`w-8 h-8 rounded-lg transition-all ${
                    form.color === c.key ? 'ring-2 ring-gray-400 ring-offset-1' : ''
                  }`}
                />
              ))}
            </div>
          </div>

          {/* 描述 */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">描述</label>
            <textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={2}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300 resize-none"
              placeholder="可选..."
            />
          </div>

          {/* 排序 */}
          <div>
            <label className="block text-xs text-gray-500 mb-1">排序权重（越小越靠前）</label>
            <input
              type="number"
              value={form.sort_order}
              onChange={(e) => setForm({ ...form, sort_order: parseInt(e.target.value) || 0 })}
              className="w-full px-3 py-2 rounded-lg border border-gray-200 text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
            />
          </div>

          {/* 设为默认 */}
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.is_default}
              onChange={(e) => setForm({ ...form, is_default: e.target.checked })}
              className="w-4 h-4 rounded border-gray-300 text-orange-500 focus:ring-orange-300"
            />
            <span className="text-sm text-gray-600">设为默认地点</span>
          </label>

          {error && (
            <p className="text-sm text-red-500 bg-red-50 rounded-lg px-3 py-2">{error}</p>
          )}

          {/* 操作按钮 */}
          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 text-sm font-medium transition-colors"
            >取消</button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2 rounded-lg bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white text-sm font-medium transition-colors"
            >{saving ? '保存中...' : isEdit ? '更新' : '创建'}</button>
          </div>
        </form>
    </Modal>
  )
}

// ============================================================
// 存储地点管理弹窗（列表 + 编辑 / 删除）
// ============================================================

function LocationManage({
  locations,
  onClose,
  onCreate,
  onEdit,
  onDelete,
}: {
  locations: LocationWithStats[]
  onClose: () => void
  onCreate: () => void
  onEdit: (loc: LocationWithStats) => void
  onDelete: (loc: LocationWithStats) => void
}) {
  return (
    <Modal onClose={onClose} className="max-w-md overflow-y-auto overscroll-contain chat-scrollbar">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-gray-800">存储地点管理</h2>
          <button
            type="button"
            onClick={onCreate}
            className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white text-xs font-medium transition-colors"
          >
            ＋ 新建地点
          </button>
        </div>

        <div className="divide-y divide-gray-100">
          {locations.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-8">暂无存储地点</p>
          ) : (
            locations.map((loc) => (
              <div key={loc.id} className="flex items-center gap-3 py-3">
                <span className="text-xl">{loc.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-medium text-gray-800 truncate">{loc.name}</span>
                    {loc.is_default && <span className="text-xs text-orange-500">★ 默认</span>}
                  </div>
                  <p className="text-xs text-gray-400">
                    {loc.item_count} 种物品 · 共 {loc.total_quantity} 件
                    {loc.description ? ` · ${loc.description}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onEdit(loc)}
                  className="p-1.5 text-gray-400 hover:text-orange-600 transition-colors"
                  title="编辑"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(loc)}
                  className="p-1.5 text-gray-400 hover:text-red-500 transition-colors"
                  title="删除"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6M1 7h22M9 7V4a1 1 0 011-1h4a1 1 0 011 1v3" />
                  </svg>
                </button>
              </div>
            ))
          )}
        </div>

        <p className="text-xs text-gray-400 mt-3">默认地点或仍有物品关联的地点不可删除。</p>
    </Modal>
  )
}
