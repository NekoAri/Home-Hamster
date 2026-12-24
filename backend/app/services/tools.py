"""
HomeHamster Agent 工具服务
定义供 LLM Function Calling 调用的工具函数
"""

from app.services import crud
from app.database import get_pool
from datetime import datetime, date
from typing import Optional
import logging

logger = logging.getLogger(__name__)


# 库存数量列是 integer，只存可计数的件数；金额单位严禁混入库存
_CURRENCY_TOKENS = ("元", "块", "¥", "￥", "rmb", "人民币")


def is_currency_unit(unit: str) -> bool:
    u = (unit or "").strip().lower()
    return any(tok in u for tok in _CURRENCY_TOKENS)


def validate_stock_quantity(quantity: float, unit: str) -> Optional[str]:
    """校验库存数量：正整数件数 + 实物单位，返回错误文案或 None。"""
    try:
        q = float(quantity)
    except (TypeError, ValueError):
        return "❌ 数量必须是可计数的整数（如 1 份、2 包），不能是金额。"
    if q <= 0:
        return "❌ 数量必须大于 0。"
    if is_currency_unit(unit):
        return (
            "❌「元/块/¥」是金额单位，不能作为库存数量或单位。"
            "只说了花了多少钱、没说几件时，请按「1 份」入库（quantity=1, unit=份），"
            "或只记账不入库；金额由记账专家处理。"
        )
    if abs(q - round(q)) > 1e-9:
        return f"❌ 库存数量须为整数（当前 {q}），请按最小计数单位换算后重试。"
    return None


# 按物品名称关键词推断 item_categories 类别（与账目分类是两套体系）
_ITEM_CATEGORY_KEYWORDS = (
    ("食品", (
        "零食", "食品", "食材", "牛奶", "酸奶", "奶茶", "饮料", "可乐", "雪碧", "果汁",
        "矿泉水", "纯净水", "饮用水", "苏打水", "咖啡", "茶叶", "啤酒", "白酒", "红酒",
        "面包", "蛋糕", "饼干", "薯片", "巧克力", "糖果", "冰淇淋", "雪糕", "果冻",
        "苹果", "香蕉", "橘子", "橙子", "葡萄", "西瓜", "草莓", "水果", "蔬菜",
        "白菜", "土豆", "番茄", "西红柿", "黄瓜", "大米", "米饭", "面条", "面粉",
        "馒头", "鸡蛋", "鸭蛋", "猪肉", "牛肉", "鸡肉", "火腿肠", "香肠", "方便面",
        "速食", "罐头", "麦片", "燕麦", "坚果", "花生", "瓜子", "食用油", "花生油",
        "酱油", "蚝油", "调味", "调料", "蜂蜜", "辣条", "糖", "肉", "鱼", "虾", "盐", "醋",
    )),
    ("药品", (
        "感冒", "退烧", "消炎", "止痛", "创可贴", "邦迪", "维生素", "保健品", "钙片",
        "鱼油", "眼药水", "膏药", "冲剂", "胶囊", "药片", "药", "碘伏", "纱布", "绷带",
    )),
    ("电子产品", (
        "手机", "电脑", "笔记本", "平板", "充电器", "充电线", "数据线", "耳机", "音箱",
        "电池", "充电宝", "插座", "插线板", "灯泡", "灯管", "键盘", "鼠标", "显示器",
        "屏幕", "路由器", "wifi", "电视", "冰箱", "洗衣机", "空调", "热水器", "电饭煲",
        "微波炉", "电磁炉", "吹风机", "剃须刀", "扫地机", "投影仪", "摄像头", "硬盘",
        "智能手表", "计算器", "u盘",
    )),
    ("日用品", (
        "纸巾", "抽纸", "卷纸", "卫生纸", "湿巾", "洗衣液", "洗衣粉", "柔顺剂",
        "洗发水", "沐浴露", "香皂", "肥皂", "牙膏", "牙刷", "漱口水", "毛巾", "浴巾",
        "洗洁精", "洗碗布", "垃圾袋", "保鲜袋", "保鲜膜", "塑料袋", "拖把", "扫把",
        "簸箕", "抹布", "衣架", "收纳箱", "收纳盒", "雨伞", "口罩", "体温计", "温度计",
        "消毒", "棉签", "梳子", "水杯", "杯子", "碗", "盘子", "筷子", "勺子", "炒锅",
        "平底锅", "蚊香", "花露水", "香水", "拖鞋", "花盆", "清洁",
    )),
    ("衣物", (
        "衣服", "上衣", "裤子", "裙子", "外套", "羽绒服", "毛衣", "t恤", "衬衫",
        "卫衣", "内衣", "内裤", "袜子", "鞋", "皮鞋", "运动鞋", "帽子", "围巾",
        "手套", "腰带",
    )),
)


async def _load_item_categories(conn) -> list[dict]:
    rows = await conn.fetch("SELECT id, name, code FROM item_categories ORDER BY id")
    return [dict(r) for r in rows]


async def lookup_item_category(conn, category: str) -> Optional[dict]:
    """按名称或编码精确匹配已有物品类别；匹配不到返回 None。"""
    requested = (category or "").strip()
    if not requested:
        return None
    cats = await _load_item_categories(conn)
    upper = requested.upper()
    for c in cats:
        if c["name"].strip() == requested or c["code"].strip().upper() == upper:
            return c
    for c in cats:
        n = c["name"].strip()
        if requested in n or (len(n) >= 2 and n in requested):
            return c
    return None


async def resolve_item_category(conn, name: str, category: str = "") -> Optional[dict]:
    """
    解析物品应归属的 item_categories 类别：
    1. 显式传入的物品类别（如"食品"/"FOOD"）优先；
    2. 否则按物品名称关键词推断；
    3. 都匹配不到时归入"其他"（绝不落成 NULL 的"未分类"）。
    """
    cats = await _load_item_categories(conn)
    if not cats:
        return None
    by_name = {c["name"].strip(): c for c in cats}

    explicit = await lookup_item_category(conn, category)
    if explicit:
        return explicit

    text = (name or "").strip().lower()
    for cat_name, keywords in _ITEM_CATEGORY_KEYWORDS:
        c = by_name.get(cat_name)
        if c and any(k in text for k in keywords):
            return c

    return by_name.get("其他") or cats[0]


async def resolve_location_binding(
    conn,
    location: str = "",
    location_id: Optional[int] = None,
    fallback_default: bool = False,
) -> tuple[Optional[int], Optional[str]]:
    """
    解析 Agent 入库应绑定的存储地点（同时返回 location_id 与规范名称）：
    1. 显式 location_id 优先，取地点表规范名称；
    2. location 文本精确匹配 → 双向包含匹配（取最长地点名），命中则绑定对应 ID 与规范名称；
    3. 都未提供且 fallback_default=True（新增物品）时绑定默认地点，与前端新增物品行为一致；
    4. 文本未匹配到已维护地点时保留自由文本（location_id=None），兼容老数据。
    """
    if location_id is not None:
        row = await conn.fetchrow(
            "SELECT id, name FROM storage_locations WHERE id = $1", location_id
        )
        if row:
            return row["id"], row["name"]
        return None, ((location or "").strip() or None)

    clean = (location or "").strip()
    if clean:
        row = await conn.fetchrow(
            "SELECT id, name FROM storage_locations WHERE name = $1 LIMIT 1", clean
        )
        if not row:
            row = await conn.fetchrow(
                """
                SELECT id, name FROM storage_locations
                WHERE $1 ILIKE '%' || name || '%' OR name ILIKE '%' || $1 || '%'
                ORDER BY LENGTH(name) DESC, is_default DESC, id ASC
                LIMIT 1
                """,
                clean,
            )
        if row:
            return row["id"], row["name"]
        return None, clean

    if fallback_default:
        row = await conn.fetchrow(
            """
            SELECT id, name FROM storage_locations
            ORDER BY is_default DESC, sort_order ASC, id ASC
            LIMIT 1
            """
        )
        if row:
            return row["id"], row["name"]
    return None, None


# ============================================================
# 工具函数定义
# 这些函数会被 LLM 通过 Function Calling 调用
# ============================================================

async def add_expense(
    amount: float,
    category: str,
    note: str = "",
    expense_type: str = "expense",
    ledger_name: str = "",
) -> str:
    """
    添加一条账目记录（支出或收入）

    Args:
        amount: 金额（正数）
        category: 分类（如 餐饮/交通/工资/购物 等）
        note: 备注信息
        expense_type: 类型，expense(支出) 或 income(收入)
        ledger_name: 账本名称（如"日常开销"、"旅行基金"等），为空则记到默认账本

    Returns:
        操作结果描述
    """
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            # 解析账本
            ledger_id = None
            ledger_label = "默认账本"
            if ledger_name:
                ledger = await crud.get_ledger_by_name(conn, ledger_name)
                if ledger:
                    ledger_id = ledger["id"]
                    ledger_label = f"{ledger['icon']} {ledger['name']}"
                else:
                    return f"❌ 未找到名为「{ledger_name}」的账本，请先创建账本或使用正确的账本名称。"

            # 如果是支出，金额转为负数存储
            actual_amount = -abs(amount) if expense_type == "expense" else abs(amount)
            record = await crud.create_account(
                conn,
                amount=actual_amount,
                category=category,
                type=expense_type,
                ledger_id=ledger_id,
                note=note,
            )
            return (
                f"✅ 已记账：{'支出' if expense_type == 'expense' else '收入'} ¥{abs(amount):.2f}"
                f" | 分类: {category} | 账本: {ledger_label}"
                f" | 备注: {note or '无'} | ID: {record['id']}"
            )
    except Exception as e:
        logger.error(f"添加账目失败: {e}")
        return f"❌ 添加账目失败: {str(e)}"


async def check_expense(
    start_date: str = "",
    end_date: str = "",
    category: str = "",
    expense_type: str = "",
    ledger_name: str = "",
    limit: int = 50,
) -> str:
    """
    查询家庭账目记录和消费统计

    Args:
        start_date: 开始日期（格式 YYYY-MM-DD），为空则默认本月1号
        end_date: 结束日期（格式 YYYY-MM-DD），为空则默认今天
        category: 账目分类筛选（如餐饮、交通等），为空则查全部分类
        expense_type: 类型筛选：expense(仅支出) 或 income(仅收入)，为空则查全部
        ledger_name: 账本名称筛选（如"日常开销"、"旅行基金"等），为空则查全部账本
        limit: 返回明细记录数量上限，默认50

    Returns:
        账目统计摘要 + 明细列表的格式化字符串
    """
    try:
        # 解析日期参数
        from datetime import datetime as dt

        now = dt.now()
        dt_start = None
        dt_end = None

        if start_date:
            try:
                dt_start = dt.strptime(start_date, "%Y-%m-%d")
            except ValueError:
                return f"❌ start_date 格式错误，请使用 YYYY-MM-DD 格式，如 2026-08-01"

        if end_date:
            try:
                dt_end = dt.strptime(end_date, "%Y-%m-%d")
                # 结束日期设为当天结束（23:59:59）
                dt_end = dt_end.replace(hour=23, minute=59, second=59)
            except ValueError:
                return f"❌ end_date 格式错误，请使用 YYYY-MM-DD 格式，如 2026-08-31"

        # 默认查询本月
        if not dt_start:
            dt_start = dt(now.year, now.month, 1)
        if not dt_end:
            dt_end = now

        type_filter = expense_type if expense_type in ("expense", "income") else None
        cat_filter = category if category else None

        pool = await get_pool()
        async with pool.acquire() as conn:
            # 解析账本
            ledger_id = None
            ledger_label = "全部账本"
            if ledger_name:
                ledger = await crud.get_ledger_by_name(conn, ledger_name)
                if ledger:
                    ledger_id = ledger["id"]
                    ledger_label = f"{ledger['icon']} {ledger['name']}"
                else:
                    return f"❌ 未找到名为「{ledger_name}」的账本。可用的账本请通过 list_ledgers 工具查看。"

            # 获取统计摘要
            summary = await crud.get_accounts_summary(conn, ledger_id=ledger_id, start_date=dt_start, end_date=dt_end)

            # 获取明细列表
            total_count = await crud.count_accounts(
                conn,
                category=cat_filter,
                type=type_filter,
                ledger_id=ledger_id,
                start_date=dt_start,
                end_date=dt_end,
            )

            records = await crud.list_accounts(
                conn,
                limit=limit,
                category=cat_filter,
                type=type_filter,
                ledger_id=ledger_id,
                start_date=dt_start,
                end_date=dt_end,
            )

        logger.info(
            f"check_expense 调用: start={dt_start.date()}, end={dt_end.date()}, "
            f"category={category!r}, type={expense_type!r}, ledger={ledger_name!r} → {total_count} 条记录"
        )

        # 构建返回文本
        lines = []
        lines.append(f"💰 账目统计（{dt_start.strftime('%Y-%m-%d')} ~ {dt_end.strftime('%Y-%m-%d')}）账本: {ledger_label}\n")
        lines.append(f"  📊 总支出: ¥{summary['total_expense']:.2f}（{summary['expense_count']} 笔）")
        lines.append(f"  📊 总收入: ¥{summary['total_income']:.2f}（{summary['income_count']} 笔）")
        lines.append(f"  📊 净额: {'+' if summary['net_amount'] >= 0 else ''}¥{summary['net_amount']:.2f}")

        # 支出分类明细
        if summary["expense_by_category"]:
            lines.append(f"\n  📋 支出分类:")
            for c in summary["expense_by_category"]:
                pct = (c["total"] / summary["total_expense"] * 100) if summary["total_expense"] > 0 else 0
                lines.append(f"    • {c['category']}: ¥{c['total']:.2f}（{c['count']} 笔，{pct:.1f}%）")

        # 收入分类明细
        if summary["income_by_category"]:
            lines.append(f"\n  📋 收入分类:")
            for c in summary["income_by_category"]:
                lines.append(f"    • {c['category']}: ¥{c['total']:.2f}（{c['count']} 笔）")

        # 明细列表
        if records:
            lines.append(f"\n📝 明细记录（共 {total_count} 条，显示 {len(records)} 条）:")
            for r in records:
                amt = abs(float(r["amount"]))
                type_label = "支出" if r["type"] == "expense" else "收入"
                occurred = r["occurred_at"]
                if hasattr(occurred, "strftime"):
                    occurred_str = occurred.strftime("%m-%d %H:%M")
                else:
                    occurred_str = str(occurred)[:11]
                note_str = f" | 备注: {r['note']}" if r.get("note") else ""
                ledger_str = f" | 账本: {r.get('ledger_name', '?')}" if not ledger_id else ""
                lines.append(
                    f"  • [{occurred_str}] {type_label} ¥{amt:.2f} | 分类: {r['category']}{ledger_str}{note_str}"
                )

            if total_count > len(records):
                lines.append(f"\n⚠️ 还有 {total_count - len(records)} 条记录未显示。")
        else:
            lines.append("\n📝 该时间段内暂无账目记录。")

        return "\n".join(lines)

    except Exception as e:
        logger.error(f"查询账目失败: {e}")
        import traceback
        traceback.print_exc()
        return f"❌ 查询账目失败: {str(e)}"


async def inventory_type(
    name: str,
    code: str,
    description: str = "",
) -> str:
    """
    新增物品类别

    Args:
        name: 类别名称（如"食品"、"日用品"）
        code: 类别编号（唯一标识，如"FOOD"、"DAILY"）
        description: 类别描述

    Returns:
        操作结果描述
    """
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            record = await crud.create_category(
                conn,
                name=name,
                code=code,
                description=description,
            )
            return (
                f"✅ 类别已添加：{name}({code})"
                + (f" | 描述: {description}" if description else "")
                + f" | ID: {record['id']}"
            )
    except Exception as e:
        logger.error(f"添加物品类别失败: {e}")
        return f"❌ 添加物品类别失败: {str(e)}"


async def check_inventory(
    name: str = "",
    location: str = "",
    barcode: str = "",
    limit: int = 50,
    category: str = "",
    location_id: Optional[int] = None,
) -> str:
    """
    查询物品库存信息

    Args:
        name: 物品名称（支持模糊搜索）
        location: 存放位置（支持模糊搜索）
        barcode: 物品条码（精确匹配）
        limit: 返回结果数量上限
        category: 物品库类别（如"食品"、"日用品"），为空则查全部类别
        location_id: 存储地点 ID（优先于 location 文本筛选）

    Returns:
        物品库存列表的格式化字符串
    """
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            cat_id = None
            if (category or "").strip():
                cat_info = await lookup_item_category(conn, category)
                if not cat_info:
                    return f"📦 未找到名为「{category}」的物品类别。"
                cat_id = cat_info["id"]

            # 先查总数
            total_count = await crud.count_inventory(
                conn,
                name=name if name else None,
                category_id=cat_id,
                location_id=location_id,
                location=location if location else None,
                barcode=barcode if barcode else None,
            )

            items = await crud.list_inventory(
                conn,
                limit=limit,
                name=name if name else None,
                category_id=cat_id,
                location_id=location_id,
                location=location if location else None,
                barcode=barcode if barcode else None,
            )

            logger.info(
                f"check_inventory 调用: name={name!r}, location={location!r}, location_id={location_id}, "
                f"barcode={barcode!r}, category={category!r}, limit={limit} → 返回 {len(items)}/{total_count} 条"
            )

            if not items:
                return "📦 未找到匹配的物品库存记录。"

            result_lines = [f"📦 共找到 {total_count} 条物品记录（本次返回 {len(items)} 条）：\n"]
            for item in items:
                expiry_str = ""
                if item.get("expiry_date"):
                    expiry_str = f" | 过期日期: {item['expiry_date']}"

                category_str = item.get("category_name") or "未分类"

                result_lines.append(
                    f"  • {item['name']} (ID:{item['id']})\n"
                    f"    数量: {item['quantity']}{item['unit']} | "
                    f"位置: {item.get('location') or '未指定'} | "
                    f"类别: {category_str}{expiry_str}"
                )

            if total_count > len(items):
                result_lines.append(f"\n⚠️ 还有 {total_count - len(items)} 条记录未显示，请增大 limit 参数查看全部。")

            return "\n".join(result_lines)
    except Exception as e:
        logger.error(f"查询物品库存失败: {e}")
        return f"❌ 查询物品库存失败: {str(e)}"


async def list_ledgers() -> str:
    """
    查询所有账本列表（含统计信息）

    Returns:
        账本列表的格式化字符串，包含每个账本的名称、图标、记录数、支出和收入
    """
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            ledgers = await crud.list_ledgers(conn, include_stats=True)

            if not ledgers:
                return "📔 当前没有任何账本，请先创建账本。"

            lines = [f"📔 共有 {len(ledgers)} 个账本：\n"]
            for l in ledgers:
                default_tag = " (默认)" if l["is_default"] else ""
                expense = abs(float(l["total_expense"]))
                income = float(l["total_income"])
                lines.append(
                    f"  • {l['icon']} {l['name']}{default_tag}\n"
                    f"    记录数: {l['record_count']} | 总支出: ¥{expense:.2f} | 总收入: ¥{income:.2f}"
                )
            return "\n".join(lines)
    except Exception as e:
        logger.error(f"查询账本列表失败: {e}")
        return f"❌ 查询账本列表失败: {str(e)}"


async def list_locations() -> str:
    """
    查询所有存储地点列表（含统计信息）

    Returns:
        地点列表的格式化字符串，包含每个地点的 ID、名称、图标、默认标记、物品数与总数量
    """
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            locations = await crud.list_locations(conn, include_stats=True)

            if not locations:
                return "📍 当前没有任何存储地点，入库时将无法绑定地点。"

            lines = [f"📍 共有 {len(locations)} 个存储地点：\n"]
            for loc in locations:
                default_tag = " (默认)" if loc["is_default"] else ""
                lines.append(
                    f"  • {loc['icon']} {loc['name']} (ID:{loc['id']}){default_tag}\n"
                    f"    物品: {loc['item_count']} 种 | 总数量: {loc['total_quantity']} 件"
                )
            return "\n".join(lines)
    except Exception as e:
        logger.error(f"查询存储地点列表失败: {e}")
        return f"❌ 查询存储地点列表失败: {str(e)}"


async def add_purchase(
    item_name: str,
    quantity: float,
    unit: str,
    amount: float,
    category: str = "",
    location: str = "",
    ledger_name: str = "",
    note: str = "",
    item_category: str = "",
) -> str:
    """
    记录一笔购物消费，同时录入/更新物品库存。当用户购买物品时（如"买了一箱牛奶花了60元"），调用此工具一次性完成记账和入库。

    Args:
        item_name: 物品名称（如"牛奶"、"抽纸"）
        quantity: 购买数量
        unit: 单位（如"箱"、"瓶"、"包"、"个"）
        amount: 花费金额（正数）
        category: 账目分类（如"购物"、"食品"），为空则默认"购物"
        location: 存放位置（如"厨房"、"冰箱"），为空则不设置
        ledger_name: 账本名称，为空则记到默认账本
        note: 备注
        item_category: 物品库类别（如"食品"、"日用品"），为空则按物品名称自动归类

    Returns:
        操作结果描述（记账+入库）
    """
    err = validate_stock_quantity(quantity, unit)
    if err:
        return err
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            # 1. 记账
            ledger_id = None
            ledger_label = "默认账本"
            if ledger_name:
                ledger = await crud.get_ledger_by_name(conn, ledger_name)
                if ledger:
                    ledger_id = ledger["id"]
                    ledger_label = f"{ledger['icon']} {ledger['name']}"
                else:
                    return f"❌ 未找到名为「{ledger_name}」的账本。"

            cat = category or "购物"
            actual_amount = -abs(amount)
            await crud.create_account(
                conn,
                amount=actual_amount,
                category=cat,
                type="expense",
                ledger_id=ledger_id,
                note=note or f"购买{item_name}",
            )

            # 2. 入库（同名物品累加数量，并绑定物品类别与存储地点）
            cat_info = await resolve_item_category(conn, item_name, item_category)
            cat_id = cat_info["id"] if cat_info else None
            cat_label = f"（类别：{cat_info['name']}）" if cat_info else ""
            explicit_loc = bool((location or "").strip())
            loc_id, loc_name = await resolve_location_binding(
                conn, location, fallback_default=False
            )
            existing = await crud.get_inventory_by_name(conn, item_name)
            if existing:
                new_qty = float(existing["quantity"]) + quantity
                update_kwargs: dict = {
                    "quantity": new_qty,
                    "category_id": cat_id if not existing.get("category_id") else None,
                }
                if explicit_loc:
                    if loc_id is not None:
                        update_kwargs["location_id"] = loc_id
                    update_kwargs["location"] = loc_name
                await crud.update_inventory(conn, existing["id"], **update_kwargs)
                final_cat = existing.get("category_name") or (cat_info["name"] if cat_info else "未分类")
                final_loc = loc_name if explicit_loc else (existing.get("location") or "未指定")
                inv_action = (
                    f"库存已更新：{item_name} {existing['quantity']}{existing['unit']} → "
                    f"{new_qty}{unit}（类别：{final_cat}，地点：{final_loc}）"
                )
            else:
                loc_id, loc_name = await resolve_location_binding(
                    conn, location, fallback_default=True
                )
                await crud.create_inventory(
                    conn,
                    name=item_name,
                    quantity=quantity,
                    unit=unit,
                    category_id=cat_id,
                    location_id=loc_id,
                    location=loc_name,
                )
                loc_label = f"，地点：{loc_name}" if loc_name else ""
                inv_action = f"新物品已入库：{item_name} {quantity}{unit}（类别：{cat_info['name'] if cat_info else '未分类'}{loc_label}）"

            logger.info(f"add_purchase: {item_name} x{quantity}{unit} ¥{amount} | 账本={ledger_label} | 物品类别={cat_label} | 地点={loc_name}")

            return (
                f"✅ 已记账+入库\n"
                f"  支出 ¥{amount:.2f} → {ledger_label}（{cat}）\n"
                f"  {inv_action}"
            )
    except Exception as e:
        logger.error(f"add_purchase 失败: {e}")
        return f"❌ 操作失败: {str(e)}"


async def add_inventory(
    name: str,
    quantity: float,
    unit: str = "个",
    location: str = "",
    note: str = "",
    category: str = "",
    location_id: Optional[int] = None,
) -> str:
    """
    添加或补充物品库存（不涉及记账）。入库时必须绑定物品类别与存储地点。

    Args:
        name: 物品名称
        quantity: 数量
        unit: 单位（如"个"、"瓶"、"箱"、"包"）
        location: 存储地点名称（建议先用 list_locations 核对，支持模糊匹配）
        note: 备注
        category: 物品库类别（如"食品"、"日用品"、"药品"、"电子产品"、"衣物"、"其他"），
                  留空则按物品名称自动归类
        location_id: 存储地点 ID（优先于 location 名称）

    Returns:
        操作结果描述（含已绑定的类别与地点）
    """
    err = validate_stock_quantity(quantity, unit)
    if err:
        return err
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            cat_info = await resolve_item_category(conn, name, category)
            cat_id = cat_info["id"] if cat_info else None
            explicit_loc = location_id is not None or bool((location or "").strip())
            loc_id, loc_name = await resolve_location_binding(
                conn, location, location_id, fallback_default=False
            )
            existing = await crud.get_inventory_by_name(conn, name)
            if existing:
                new_qty = float(existing["quantity"]) + quantity
                update_kwargs: dict = {
                    "quantity": new_qty,
                    "category_id": cat_id if not existing.get("category_id") else None,
                }
                if explicit_loc:
                    if loc_id is not None:
                        update_kwargs["location_id"] = loc_id
                    update_kwargs["location"] = loc_name
                await crud.update_inventory(conn, existing["id"], **update_kwargs)
                final_cat = existing.get("category_name") or (cat_info["name"] if cat_info else "未分类")
                final_loc = loc_name if explicit_loc else (existing.get("location") or "未指定")
                return (
                    f"✅ 库存已更新：{name} {existing['quantity']}{existing['unit']} → "
                    f"{new_qty}{unit}（类别：{final_cat}，地点：{final_loc}）"
                )
            else:
                # 新物品：未指定地点时自动绑定默认地点，与前端新增物品行为一致
                loc_id, loc_name = await resolve_location_binding(
                    conn, location, location_id, fallback_default=True
                )
                await crud.create_inventory(
                    conn,
                    name=name,
                    quantity=quantity,
                    unit=unit,
                    category_id=cat_id,
                    location_id=loc_id,
                    location=loc_name,
                )
                cat_label = f"类别：{cat_info['name'] if cat_info else '未分类'}"
                loc_label = f"地点：{loc_name}" if loc_name else "地点：未设置"
                return f"✅ 新物品已入库：{name} {quantity}{unit}（{cat_label}，{loc_label}）"
    except Exception as e:
        logger.error(f"add_inventory 失败: {e}")
        return f"❌ 操作失败: {str(e)}"


async def consume_inventory(
    name: str,
    quantity: float,
    unit: str = "",
    note: str = "",
) -> str:
    """
    领用/消耗物品库存（数量减少，不涉及记账）。当用户使用、吃掉、用掉、送人、丢弃物品时调用。

    Args:
        name: 物品名称（精确匹配，可先用 check_inventory 确认）
        quantity: 消耗数量（正数）
        unit: 单位（留空则沿用库存中记录的单位）
        note: 备注

    Returns:
        操作结果描述（含剩余数量）
    """
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            existing = await crud.get_inventory_by_name(conn, name)
            if not existing:
                return f"❌ 库存中没有找到「{name}」，请先用 check_inventory 确认物品名称。"

            used_unit = unit or existing["unit"]
            if is_currency_unit(existing["unit"]):
                return (
                    f"❌「{name}」的库存单位记录为「{existing['unit']}」，"
                    "是此前把金额误当数量入库的异常数据，不能按份数扣减。"
                    "请先在物品管理中修正或删除该记录，再重新按实际份数操作。"
                )
            err = validate_stock_quantity(quantity, used_unit)
            if err:
                return err

            old_qty = float(existing["quantity"])
            new_qty = old_qty - abs(quantity)
            if new_qty < 0:
                new_qty = 0.0

            await crud.update_inventory(conn, existing["id"], quantity=new_qty)
            logger.info(f"consume_inventory: {name} {old_qty} → {new_qty} | {note}")

            # 顺带解决该物品的待处理提醒（用户已经处理了物品本身）
            try:
                ev_rows = await conn.fetch(
                    "SELECT id, title FROM events "
                    "WHERE ref_type = 'inventory' AND ref_id = $1 "
                    "AND status IN ('pending', 'snoozed')",
                    existing["id"],
                )
                for ev in ev_rows:
                    await crud.set_event_status(conn, ev["id"], "done")
                if ev_rows:
                    logger.info(f"consume_inventory: 已自动完成 {len(ev_rows)} 条相关提醒")
            except Exception as ev_err:
                logger.warning(f"consume_inventory 自动完成提醒失败（不影响库存扣减）: {ev_err}")

            msg = (
                f"✅ 已领用：{name} {abs(quantity)}{used_unit}"
                f"（剩余 {new_qty:g}{existing['unit']}）"
            )
            if old_qty < abs(quantity):
                msg += "\n⚠️ 领用数量超过库存，已按实际清零处理。"
            if new_qty == 0:
                msg += "\n📢 该物品库存已用完，建议补充采购。"
            return msg
    except Exception as e:
        logger.error(f"consume_inventory 失败: {e}")
        return f"❌ 领用库存失败: {str(e)}"


async def complete_event(name: str, note: str = "") -> str:
    """
    把用户口头确认的事项（如"牛奶喝了"、"纸巾补过了"）对应到待处理事件并标记完成。
    先按物品名找库存关联事件，再按标题模糊匹配兜底。
    """
    try:
        pool = await get_pool()
        async with pool.acquire() as conn:
            matched = []
            # 1) 物品名精确关联：inventory 事件的 ref_id 指向同名物品
            item = await crud.get_inventory_by_name(conn, name)
            if item:
                rows = await conn.fetch(
                    """
                    SELECT * FROM events
                    WHERE ref_type = 'inventory' AND ref_id = $1
                      AND status IN ('pending', 'snoozed')
                    """,
                    item["id"],
                )
                matched.extend(dict(r) for r in rows)

            # 2) 标题模糊匹配兜底（如交费/待办类事件）
            if not matched:
                rows = await conn.fetch(
                    """
                    SELECT * FROM events
                    WHERE status IN ('pending', 'snoozed')
                      AND title ILIKE '%' || $1 || '%'
                    LIMIT 5
                    """,
                    name,
                )
                matched.extend(dict(r) for r in rows)

            if not matched:
                return (
                    f"ℹ️ 没有找到与「{name}」相关的待处理提醒。"
                    "相关事项可能已经完成或被忽略。"
                )

            done = 0
            titles = []
            for e in matched:
                await crud.set_event_status(conn, e["id"], "done")
                done += 1
                titles.append(e["title"])

            logger.info(f"complete_event: 「{name}」→ 完成 {done} 条事件: {titles}")
            msg = f"✅ 已完成 {done} 条提醒：{'、'.join(titles)}"
            if note:
                msg += f"（{note}）"
            return msg
    except Exception as e:
        logger.error(f"complete_event 失败: {e}")
        return f"❌ 标记完成失败: {str(e)}"


# ============================================================
# OpenAI Function Calling 工具定义
# 将上面的函数定义为 OpenAI tools 格式，供 Agent 使用
# ============================================================

# OpenAI 格式的工具定义（OpenAI / DeepSeek / Ollama / 智谱 等兼容供应商通用）
# Anthropic 供应商会在 llm_provider.py 中自动转换格式
TOOLS_DEFINITION_OPENAI = [
    {
        "type": "function",
        "function": {
            "name": "add_purchase",
            "description": "记录一笔购物消费，同时自动录入或更新物品库存。当用户说买了某样东西、采购物品、购物消费时（如'买了一箱牛奶花了60元'、'买了2包纸巾30元'），调用此工具一次性完成记账和入库。如果用户只是花钱但没有具体物品（如打车、交水电费），用 add_expense 而非此工具。",
            "parameters": {
                "type": "object",
                "properties": {
                    "item_name": {
                        "type": "string",
                        "description": "物品名称，如：牛奶、抽纸、大米",
                    },
                    "quantity": {
                        "type": "number",
                        "description": "购买数量",
                    },
                    "unit": {
                        "type": "string",
                        "description": "单位，如：箱、瓶、包、个、袋",
                    },
                    "amount": {
                        "type": "number",
                        "description": "花费金额（正数），如 60.5",
                    },
                    "category": {
                        "type": "string",
                        "description": "账目分类（非物品库类别），如：餐饮、购物、交通。不传则默认'购物'。",
                    },
                    "item_category": {
                        "type": "string",
                        "description": "物品库类别名称，如：食品、日用品、药品、电子产品、衣物、其他。不传则按物品名称自动归类；不要填账目分类。",
                    },
                    "location": {
                        "type": "string",
                        "description": "存放位置，如：厨房、冰箱、卧室。不传则不设置。",
                    },
                    "ledger_name": {
                        "type": "string",
                        "description": "账本名称，如：日常开销、家庭公共。不传则记到默认账本。",
                    },
                    "note": {
                        "type": "string",
                        "description": "备注信息",
                    },
                },
                "required": ["item_name", "quantity", "unit", "amount"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "add_expense",
            "description": "添加一条家庭账目记录（支出或收入），可指定账本。凡是花钱、收入、记账都调用此工具，包括购买具体物品时的记账部分（如买零食花了13.5元，就记支出13.5元、分类餐饮或购物、备注零食）；物品入库由库存专家负责，本 Agent 没有 add_purchase 工具，不要调用它。",
            "parameters": {
                "type": "object",
                "properties": {
                    "amount": {
                        "type": "number",
                        "description": "金额（正数），例如 50.5 表示 50.5 元",
                    },
                    "category": {
                        "type": "string",
                        "description": "账目分类，如：餐饮、交通、购物、工资、娱乐、医疗、教育、住房等",
                    },
                    "note": {
                        "type": "string",
                        "description": "备注信息，如消费的具体内容",
                    },
                    "expense_type": {
                        "type": "string",
                        "enum": ["expense", "income"],
                        "description": "类型：expense=支出，income=收入。默认为 expense",
                    },
                    "ledger_name": {
                        "type": "string",
                        "description": "账本名称，如：日常开销、家庭公共、旅行基金、孩子教育、投资理财。不传则记到默认账本。可通过 list_ledgers 工具查看所有账本。",
                    },
                },
                "required": ["amount", "category"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "check_expense",
            "description": "查询家庭账目记录和消费统计，可按账本筛选。当用户想查看花了多少钱、收入情况、消费记录、账目明细、某时间段的支出统计、某个账本的情况时调用此工具。例如'这个月花了多少钱'、'日常开销花了多少'、'旅行基金花了多少'、'上个月消费多少'等。",
            "parameters": {
                "type": "object",
                "properties": {
                    "start_date": {
                        "type": "string",
                        "description": "查询开始日期，格式 YYYY-MM-DD，如 2026-08-01。为空则默认本月1号。",
                    },
                    "end_date": {
                        "type": "string",
                        "description": "查询结束日期，格式 YYYY-MM-DD，如 2026-08-31。为空则默认今天。",
                    },
                    "category": {
                        "type": "string",
                        "description": "按分类筛选，如：餐饮、交通、购物、工资、娱乐、医疗、教育、住房等。为空则查全部分类。",
                    },
                    "expense_type": {
                        "type": "string",
                        "enum": ["expense", "income"],
                        "description": "类型筛选：expense=仅查支出，income=仅查收入。为空则查全部。",
                    },
                    "ledger_name": {
                        "type": "string",
                        "description": "按账本名称筛选，如：日常开销、家庭公共、旅行基金、孩子教育、投资理财。为空则查全部账本。可通过 list_ledgers 工具查看所有账本。",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "返回明细记录数量上限，默认50。",
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_ledgers",
            "description": "查询所有账本列表（含统计信息）。当用户想知道有哪些账本、每个账本花了多少、各账本的收支情况时调用此工具。例如'我有哪些账本'、'各账本情况'、'旅行基金花了多少'等。",
            "parameters": {
                "type": "object",
                "properties": {},
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "list_locations",
            "description": "查询所有已维护的存储地点列表（含 ID、名称、图标、默认标记、物品统计）。当用户提到存放位置、或入库/查询需要绑定存储地点时，先调用此工具核对可用地点，不要编造地点名称。",
            "parameters": {
                "type": "object",
                "properties": {},
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "check_inventory",
            "description": "查询家庭物品库存信息。当用户想知道家里有什么物品、某物品库存多少、某位置的物品时调用此工具。",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "description": "物品名称（支持模糊搜索），如：牛奶、纸巾",
                    },
                    "location": {
                        "type": "string",
                        "description": "存放位置名称（模糊搜索），建议先用 list_locations 核对",
                    },
                    "location_id": {
                        "type": "integer",
                        "description": "存储地点 ID（来自 list_locations），优先于 location 名称筛选",
                    },
                    "barcode": {
                        "type": "string",
                        "description": "物品条码（精确匹配）",
                    },
                    "category": {
                        "type": "string",
                        "description": "物品库类别筛选，如：食品、日用品、药品、电子产品、衣物、其他。不传则查全部类别。",
                    },
                    "limit": {
                        "type": "integer",
                        "description": "返回结果数量上限，默认50。查询全部库存时不要传此参数或传50。",
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "add_inventory",
            "description": "添加或补充物品库存（不涉及记账）。quantity 必须是可计数的整数件数，unit 必须是实物单位（个/份/包/瓶/袋/箱），绝不能把金额当数量、绝不能填「元/块」为单位。用户只说'买了13.5元零食'而没说几件时，按 quantity=1、unit='份' 入库，金额由记账专家处理。入库时必须传 category 归入物品库现有类别（食品/日用品/药品/电子产品/衣物/其他），不要填账目分类（餐饮/购物/交通）；同时必须绑定存储地点：用户提到位置时先用 list_locations 核对并传 location 或 location_id，未提位置则留空由系统绑定默认地点，严禁编造地点。",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "description": "物品名称，如：牛奶、抽纸",
                    },
                    "quantity": {
                        "type": "number",
                        "description": "可计数的整数件数（如 1、2），绝不是金额",
                    },
                    "unit": {
                        "type": "string",
                        "description": "实物单位，如：个、份、瓶、箱、包、袋；严禁填元/块/¥",
                    },
                    "category": {
                        "type": "string",
                        "description": "物品库类别：食品、日用品、药品、电子产品、衣物、其他（或库中已存在的其他类别名）。必须填物品库类别，不要填账目分类；留空则由系统按物品名称自动归类。",
                    },
                    "location": {
                        "type": "string",
                        "description": "存储地点名称（如：厨房、冰箱、默认位置），建议先调用 list_locations 核对后再填入；留空则新建物品自动绑定默认地点、已有物品沿用原地点",
                    },
                    "location_id": {
                        "type": "integer",
                        "description": "存储地点 ID（来自 list_locations），优先于 location 名称，用于精确绑定地点",
                    },
                    "note": {
                        "type": "string",
                        "description": "备注信息",
                    },
                },
                "required": ["name", "quantity", "unit"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "consume_inventory",
            "description": "领用/消耗物品库存（按件数减少、不涉及记账）。当用户说用掉、吃掉、喝掉、用完、送人、丢弃某物品时调用。quantity 是整数件数，绝不是金额；用户未说具体数量时按 1 份扣减（语义为全部用完则按现有库存一次清零）。",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "description": "物品名称，如：牛奶、抽纸",
                    },
                    "quantity": {
                        "type": "number",
                        "description": "消耗件数（正整数，不是金额）",
                    },
                    "unit": {
                        "type": "string",
                        "description": "实物单位，留空则沿用库存中记录的单位",
                    },
                    "note": {
                        "type": "string",
                        "description": "备注信息",
                    },
                },
                "required": ["name", "quantity"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "inventory_type",
            "description": "新增物品类别。当用户需要添加新的物品分类时调用此工具。",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "description": "类别名称，如：食品、日用品、药品",
                    },
                    "code": {
                        "type": "string",
                        "description": "类别编号（英文大写），如：FOOD、DAILY、MEDICINE",
                    },
                    "description": {
                        "type": "string",
                        "description": "类别描述信息",
                    },
                },
                "required": ["name", "code"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "complete_event",
            "description": "把用户口头确认的提醒事项标记完成。当用户说某件事已经做了/喝完了/补货了/处理掉了，而系统里有对应提醒时调用，如'牛奶喝了'、'水费交过了'、'纸巾补了'。只负责把提醒标记完成；如果用户同时说明了消耗数量，先用 consume_inventory 减库存，再用此工具完成提醒。",
            "parameters": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "description": "事项/物品关键词，如：牛奶、水费、纸巾",
                    },
                    "note": {
                        "type": "string",
                        "description": "补充说明（可选）",
                    },
                },
                "required": ["name"],
            },
        },
    },
]


# 工具名称到函数的映射表
TOOL_FUNCTIONS = {
    "add_purchase": add_purchase,
    "add_expense": add_expense,
    "check_expense": check_expense,
    "list_ledgers": list_ledgers,
    "check_inventory": check_inventory,
    "list_locations": list_locations,
    "add_inventory": add_inventory,
    "consume_inventory": consume_inventory,
    "inventory_type": inventory_type,
    "complete_event": complete_event,
}


# ============================================================
# 按子 Agent 归属分组的工具集（主从架构）
# ============================================================
#
# 主 Agent 不再直接持有数据库工具，而是把任务分派给子 Agent；
# 子 Agent 只能看到自己职责范围内的工具，避免跨域越权操作。
#
# 说明：add_purchase（购物=记账+入库）在拆分后不再归属任何单个子 Agent，
# 由主 Agent 把"记支出"和"入库"分别派给两个子 Agent 协作完成。
# 函数本身保留，供脚本/兼容调用。

BOOKKEEPING_TOOL_NAMES = ("add_expense", "check_expense", "list_ledgers")
INVENTORY_TOOL_NAMES = (
    "add_inventory",
    "consume_inventory",
    "check_inventory",
    "list_locations",
    "inventory_type",
    "complete_event",
)


def _select_tool_definitions(names: tuple[str, ...]) -> list[dict]:
    """按名称从全量工具定义中筛选出子集"""
    wanted = set(names)
    return [t for t in TOOLS_DEFINITION_OPENAI if t["function"]["name"] in wanted]


# 记账子 Agent 的工具集
BOOKKEEPING_TOOLS = _select_tool_definitions(BOOKKEEPING_TOOL_NAMES)
BOOKKEEPING_FUNCTIONS = {n: TOOL_FUNCTIONS[n] for n in BOOKKEEPING_TOOL_NAMES}

# 库存子 Agent 的工具集
INVENTORY_TOOLS = _select_tool_definitions(INVENTORY_TOOL_NAMES)
INVENTORY_FUNCTIONS = {n: TOOL_FUNCTIONS[n] for n in INVENTORY_TOOL_NAMES}

# 向后兼容别名
TOOLS_DEFINITION = TOOLS_DEFINITION_OPENAI
