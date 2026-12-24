"""
存储地点管理路由
提供存储地点的增删查改 RESTful API，仿照账本（ledgers）实现
"""

from fastapi import APIRouter, HTTPException, Query
from app.models import LocationCreate, LocationUpdate, LocationResponse, LocationWithStatsResponse
from app.services import crud
from app.database import get_pool

router = APIRouter(prefix="/api/locations", tags=["存储地点管理"])


@router.post("", response_model=LocationResponse, summary="创建存储地点")
async def create_location(location: LocationCreate):
    """创建一个新的存储地点"""
    pool = await get_pool()
    async with pool.acquire() as conn:
        try:
            return await crud.create_location(
                conn,
                name=location.name,
                icon=location.icon,
                color=location.color,
                description=location.description,
                is_default=location.is_default,
                sort_order=location.sort_order,
            )
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))


@router.get("", summary="查询存储地点列表")
async def list_locations(
    with_stats: bool = Query(False, description="是否包含统计信息（物品种类数、物品总数量）"),
):
    """查询所有存储地点，可选包含统计信息"""
    pool = await get_pool()
    async with pool.acquire() as conn:
        return await crud.list_locations(conn, include_stats=with_stats)


@router.get("/{location_id}", response_model=LocationResponse, summary="查询单个存储地点")
async def get_location(location_id: int):
    """根据 ID 查询存储地点"""
    pool = await get_pool()
    async with pool.acquire() as conn:
        record = await crud.get_location(conn, location_id)
        if not record:
            raise HTTPException(status_code=404, detail="存储地点不存在")
        return record


@router.put("/{location_id}", response_model=LocationResponse, summary="更新存储地点")
async def update_location(location_id: int, location: LocationUpdate):
    """更新存储地点信息（改名时同步关联物品的位置文本）"""
    pool = await get_pool()
    async with pool.acquire() as conn:
        try:
            record = await crud.update_location(conn, location_id, **location.model_dump())
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))
        if not record:
            raise HTTPException(status_code=404, detail="存储地点不存在")
        return record


@router.delete("/{location_id}", summary="删除存储地点")
async def delete_location(location_id: int):
    """删除存储地点（不允许删除默认地点或仍有物品关联的地点）"""
    pool = await get_pool()
    async with pool.acquire() as conn:
        success = await crud.delete_location(conn, location_id)
        if not success:
            raise HTTPException(
                status_code=400,
                detail="无法删除：存储地点是默认地点或仍有物品关联"
            )
        return {"message": "删除成功", "id": location_id}
