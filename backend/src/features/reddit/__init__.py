from .view_top_theme import handle as view_top_theme_handle

# Maps feature_id (must match frontend) → async handler(request, env)
router = {
    "reddit.view-top-theme": view_top_theme_handle,
}
