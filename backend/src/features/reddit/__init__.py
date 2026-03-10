from .view_top_theme import handle as view_top_theme_handle
from .past_pain_point_trend_analyzer import handle as view_last_months_trends_handle

# Maps feature_id (must match frontend) → async handler(request, env)
router = {
    "reddit.view-top-theme": view_top_theme_handle,
    "reddit.view-last-months-trends": view_last_months_trends_handle,
}
