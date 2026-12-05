from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
import time
import json
import os
import asyncio
import subprocess
from typing import Dict

from .. import monitor
from ..hardware import get_hardware_info, get_gpu_info
try:
    from ..app_config import get_server_config, get_display_config, get_web_ui_config
except Exception:  # 部署遗漏 app_config 时回退默认配置
    def get_server_config():
        return {"host": "0.0.0.0", "port": 8001}
    def get_display_config():
        return {"show_network": True, "show_battery": True}
    def get_web_ui_config():
        return {"page_title": {"enable": False, "lang": {}}, "web_title": {"enable": False, "lang": {}}}

api_router = APIRouter(prefix="/api")

CACHE_FILE = "tmp.json"
WS_PUSH_INTERVAL = 1.0  # WebSocket 推送间隔（秒）

# 由 main.py 在 app 创建后注入的 API 文档数据（从真实路由生成，避免硬编码漂移）
_ENDPOINTS_DOC: list = []


def register_endpoints_doc(routes):
    """接收 api_router.routes，提取 HTTP 接口元信息供 /api/endpoints 返回。
    直接从 api_router 取（而非 app.routes）：新版 FastAPI 用 _IncludedRouter
    延迟展开子路由，app.routes 在注册时仍是空的。
    api_router 自带 /api 前缀，子路由 path 已是完整路径，无需再加前缀。"""
    global _ENDPOINTS_DOC
    doc = []
    for r in routes:
        methods = getattr(r, "methods", None) or set()
        path = getattr(r, "path", "")
        # 只保留常规 HTTP 方法，WebSocket 路由没有 methods
        for m in sorted(methods):
            if m not in ("GET", "POST", "PUT", "DELETE", "PATCH"):
                continue
            handler = getattr(r, "endpoint", None)
            summary = (getattr(handler, "__doc__", "") or "").strip().split("\n")[0]
            doc.append({"method": m, "path": path, "summary": summary})
    _ENDPOINTS_DOC = doc


@api_router.get("/health")
async def health_check():
    """轻量健康检查，不触发任何硬件采集，用于前端心跳检测"""
    return {"status": "ok"}


@api_router.get("/config")
async def get_app_config():
    """返回前端所需的运行配置：监听地址端口与显示开关"""
    server_cfg = get_server_config()
    display_cfg = get_display_config()
    web_ui_cfg = get_web_ui_config()
    return {
        "host": server_cfg.get("host", "0.0.0.0"),
        "port": int(server_cfg.get("port", 8001)),
        "show_network": bool(display_cfg.get("show_network", True)),
        "show_battery": bool(display_cfg.get("show_battery", True)),
        "web_ui": web_ui_cfg,
    }


@api_router.get("/")
async def root():
    """健康检查"""
    return {"status": "ok", "message": "SystemStatus API"}


@api_router.get("/version")
async def get_version():
    """获取Git版本信息"""
    try:
        import subprocess
        git_hash = subprocess.check_output(
            ['git', 'rev-parse', '--short', 'HEAD'],
            cwd=os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))),
            stderr=subprocess.DEVNULL
        ).decode('utf-8').strip()
        return {"version": git_hash}
    except:
        return {"version": "unknown"}


def _git_info() -> Dict:
    """现场执行 git 命令读取版本信息（不缓存，保证拿到当前 checkout 状态）。"""
    # api.py 位于 <root>/backend/routers/api.py，向上 3 层即项目根
    repo_root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    result = {
        "commit": "unknown", "short": "unknown", "branch": "unknown",
        "commit_time": "", "dirty": False,
    }

    def run(args):
        try:
            return subprocess.check_output(
                args, cwd=repo_root, stderr=subprocess.DEVNULL
            ).decode("utf-8", errors="ignore").strip()
        except Exception:
            return ""

    result["short"] = run(["git", "rev-parse", "--short", "HEAD"]) or "unknown"
    result["commit"] = run(["git", "rev-parse", "HEAD"]) or "unknown"
    result["branch"] = run(["git", "rev-parse", "--abbrev-ref", "HEAD"]) or "unknown"
    result["commit_time"] = run(["git", "log", "-1", "--format=%cI"])
    result["dirty"] = bool(run(["git", "status", "--porcelain"]))
    return result


@api_router.get("/about")
async def get_about():
    """返回面板关于信息：GitHub 仓库与现场 git 版本信息"""
    return {
        "name": "SystemStatus",
        "repository": "https://github.com/EndlessPixel/SystemStatus",
        "issues": "https://github.com/EndlessPixel/SystemStatus/issues",
        "dockerhub": "https://hub.docker.com/r/systemmini/systemstatus",
        "license": "Apache-2.0",
        "git": _git_info(),
    }


@api_router.get("/endpoints")
async def get_endpoints():
    """返回面板所有 HTTP API 接口清单（由路由现场生成）"""
    return {"endpoints": _ENDPOINTS_DOC}


@api_router.get("/data")
async def get_data():
    """一次性获取完整监控快照（硬件信息 + 实时数据 + 磁盘）"""
    return monitor.get_full_snapshot()


@api_router.get("/cache")
async def get_cache():
    """从 tmp.json 缓存文件读取完整快照，文件不存在时实时生成"""
    try:
        if os.path.exists(CACHE_FILE):
            with open(CACHE_FILE, 'r', encoding='utf-8') as f:
                return json.load(f)
    except Exception:
        pass
    return monitor.get_full_snapshot()


@api_router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    """实时监控 WebSocket：连接后按固定间隔推送完整快照"""
    await websocket.accept()
    try:
        while True:
            try:
                await websocket.send_json(monitor.get_full_snapshot())
            except Exception:
                break
            await asyncio.sleep(WS_PUSH_INTERVAL)
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
