# Feature modules, one sub-package per platform.
# Each platform package exports a `router` dict mapping feature_id → handler coroutine.
# entry.py routes /features/<platform>/<feature_id> requests here.

from .reddit import router as reddit_router
from .facebook import router as facebook_router
from .instagram import router as instagram_router
from .tiktok import router as tiktok_router

routers = {
    "reddit": reddit_router,
    "facebook": facebook_router,
    "instagram": instagram_router,
    "tiktok": tiktok_router,
}
