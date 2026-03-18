from workers import Response, WorkerEntrypoint
import js
from pyodide.ffi import to_js
from features import routers as feature_routers

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any, Dict, Optional
from urllib.parse import parse_qs, urlencode, urlparse


async def _fetch(url: str, **opts) -> Any:
    """Wrapper around js.fetch that properly converts Python dicts to JS objects."""
    if opts:
        return await js.fetch(url, to_js(opts, dict_converter=js.Object.fromEntries))
    return await js.fetch(url)


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def _make_token(payload: Dict[str, Any], secret: str) -> str:
    header = {"alg": "HS256", "typ": "JWT"}
    header_b64 = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    sig_b64 = _b64url_encode(sig)
    return f"{header_b64}.{payload_b64}.{sig_b64}"


def _verify_token(token: str, secret: str) -> Optional[Dict[str, Any]]:
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        header_b64, payload_b64, sig_b64 = parts
    except ValueError:
        return None
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_sig = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    try:
        given_sig = _b64url_decode(sig_b64)
    except Exception:
        return None
    if not hmac.compare_digest(expected_sig, given_sig):
        return None
    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except Exception:
        return None
    exp = payload.get("exp")
    if isinstance(exp, (int, float)) and exp < time.time():
        return None
    return payload


def _cors_headers() -> Dict[str, str]:
    return {"Access-Control-Allow-Origin": "*"}


def _auth_user(request, jwt_secret: str) -> Optional[Dict[str, Any]]:
    """Extract and verify the Bearer JWT from a request. Returns payload or None."""
    try:
        auth = request.headers.get("Authorization") if hasattr(request, "headers") else None
    except Exception:
        auth = None
    if not auth or not auth.startswith("Bearer "):
        return None
    return _verify_token(auth.removeprefix("Bearer ").strip(), jwt_secret)


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        url = urlparse(request.url)
        path = url.path
        origin = f"{url.scheme}://{url.netloc}"

        # Handle CORS preflight
        if request.method == "OPTIONS":
            return Response(
                None,
                headers={
                    **_cors_headers(),
                    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
                    "Access-Control-Allow-Headers": "Content-Type, Authorization",
                },
            )

        client_id = getattr(self.env, "GOOGLE_CLIENT_ID", None)
        client_secret = getattr(self.env, "GOOGLE_CLIENT_SECRET", None)
        frontend_url = (getattr(self.env, "FRONTEND_URL", None) or "http://localhost:5173").rstrip("/")
        jwt_secret = getattr(self.env, "JWT_SECRET", "dev-secret")

        # GET /auth/google/url — return Google authorization URL
        if path == "/auth/google/url" and request.method == "GET":
            if not client_id:
                return Response.json(
                    {"error": "GOOGLE_CLIENT_ID not configured"},
                    status=500,
                    headers=_cors_headers(),
                )
            redirect_uri = f"{origin}/auth/google/callback"
            state = secrets.token_urlsafe(32)
            params = {
                "client_id": client_id,
                "redirect_uri": redirect_uri,
                "response_type": "code",
                "scope": "openid email profile",
                "state": state,
            }
            auth_url = "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(params)
            return Response.json({"url": auth_url, "state": state}, headers=_cors_headers())

        # GET /auth/google/callback — exchange code, create/find user, redirect to frontend with token
        if path == "/auth/google/callback" and request.method == "GET":
            qs = parse_qs(url.query) if url.query else {}
            code = (qs.get("code") or [None])[0]
            if not code or not client_id or not client_secret:
                return Response.redirect(f"{frontend_url}?error=missing_config", 302)
            redirect_uri = f"{origin}/auth/google/callback"
            token_body = urlencode({
                "code": code,
                "client_id": client_id,
                "client_secret": client_secret,
                "redirect_uri": redirect_uri,
                "grant_type": "authorization_code",
            })
            token_req = await _fetch(
                "https://oauth2.googleapis.com/token",
                method="POST",
                headers={"Content-Type": "application/x-www-form-urlencoded"},
                body=token_body,
            )
            if not (200 <= int(token_req.status) < 300):
                return Response.redirect(f"{frontend_url}?error=token_exchange_failed", 302)
            try:
                token_resp = (await token_req.json()).to_py()
            except Exception:
                return Response.redirect(f"{frontend_url}?error=token_exchange_failed", 302)
            access_token = token_resp.get("access_token")
            if not access_token:
                return Response.redirect(f"{frontend_url}?error=no_access_token", 302)
            userinfo_req = await _fetch(
                "https://www.googleapis.com/oauth2/v2/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if not (200 <= int(userinfo_req.status) < 300):
                return Response.redirect(f"{frontend_url}?error=userinfo_failed", 302)
            try:
                userinfo = (await userinfo_req.json()).to_py()
            except Exception:
                return Response.redirect(f"{frontend_url}?error=userinfo_failed", 302)
            email = (userinfo.get("email") or "").strip().lower()
            if not email:
                return Response.redirect(f"{frontend_url}?error=no_email", 302)
            try:
                await self.env.DB.prepare(
                    "INSERT OR IGNORE INTO users (email) VALUES (?);"
                ).bind(email).run()
                row = await self.env.DB.prepare(
                    "SELECT id FROM users WHERE email = ?"
                ).bind(email).first()
            except Exception:
                return Response.redirect(f"{frontend_url}?error=db_failed", 302)
            user_id = row.to_py().get("id") if row else None
            payload = {"sub": user_id, "email": email, "exp": int(time.time()) + 60 * 60 * 24 * 7}
            token = _make_token(payload, jwt_secret)
            return Response.redirect(f"{frontend_url}?token={token}", 302)

        # GET /preferences — load saved preferences for the current user
        if path == "/preferences" and request.method == "GET":
            payload = _auth_user(request, jwt_secret)
            if not payload:
                return Response.json({"error": "unauthorized"}, status=401, headers=_cors_headers())
            user_id = payload.get("sub")
            try:
                row = await self.env.DB.prepare(
                    "SELECT data FROM user_preferences WHERE user_id = ?"
                ).bind(user_id).first()
            except Exception as e:
                return Response.json({"error": str(e)}, status=500, headers=_cors_headers())
            data = row.to_py().get("data", "{}") if row else "{}"
            try:
                prefs = json.loads(data)
            except Exception:
                prefs = {}
            return Response.json(prefs, headers=_cors_headers())

        # PUT /preferences — save preferences for the current user (full replace)
        if path == "/preferences" and request.method == "PUT":
            payload = _auth_user(request, jwt_secret)
            if not payload:
                return Response.json({"error": "unauthorized"}, status=401, headers=_cors_headers())
            user_id = payload.get("sub")
            try:
                body = await request.json()
                data = json.dumps(body.to_py() if hasattr(body, "to_py") else body)
            except Exception:
                return Response.json({"error": "invalid JSON body"}, status=400, headers=_cors_headers())
            try:
                await self.env.DB.prepare(
                    "INSERT INTO user_preferences (user_id, data) VALUES (?, ?) "
                    "ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, "
                    "updated_at = CURRENT_TIMESTAMP;"
                ).bind(user_id, data).run()
            except Exception as e:
                return Response.json({"error": str(e)}, status=500, headers=_cors_headers())
            return Response.json({"ok": True}, headers=_cors_headers())

        # GET /me — return current user from Bearer token
        if path == "/me" and request.method == "GET":
            auth = request.headers.get("Authorization") if hasattr(request, "headers") else None
            if not auth or not auth.startswith("Bearer "):
                return Response.json(
                    {"error": "missing Authorization header"},
                    status=401,
                    headers=_cors_headers(),
                )
            token = auth.removeprefix("Bearer ").strip()
            payload = _verify_token(token, jwt_secret)
            if not payload:
                return Response.json(
                    {"error": "invalid or expired token"},
                    status=401,
                    headers=_cors_headers(),
                )
            return Response.json(
                {"user_id": payload.get("sub"), "email": payload.get("email")},
                headers=_cors_headers(),
            )

        # Logic for POST – write to minimal `users` table (existing test)
        if path == "/" and request.method == "POST":
            try:
                data = await request.json()
                email = data.get("email") or "test@example.com"
                stmt = self.env.DB.prepare(
                    "INSERT OR IGNORE INTO users (email) VALUES (?);"
                ).bind(email)
                await stmt.run()
                return Response.json(
                    {"message": "User saved!", "email": email},
                    headers=_cors_headers(),
                )
            except Exception as e:
                return Response.json(
                    {"error": str(e)},
                    status=500,
                    headers=_cors_headers(),
                )

        if path == "/" and request.method == "GET":
            return Response(
                "PainPointer backend. Use POST to test, /auth/google/url for Google sign-in.",
                headers=_cors_headers(),
            )

        # POST /features/reddit/scrape-batch
        # Body: { niche_id, subreddit, before (epoch int or null) }
        # Fetches up to 100 posts from PullPush and inserts them into D1.
        # Returns: { stored, batch_size, total, next_before, done }
        if path == "/features/reddit/scrape-batch" and request.method == "POST":
            payload = _auth_user(request, jwt_secret)
            if not payload:
                return Response.json({"error": "unauthorized"}, status=401, headers=_cors_headers())
            try:
                body = await request.json()
                niche_id  = str(body.get("niche_id", ""))
                raw_sub   = str(body.get("subreddit", "")).strip().lower()
                subreddit = raw_sub[2:] if raw_sub.startswith("r/") else raw_sub
                before_cursor = body.get("before", None)
                user_id = payload.get("sub")

                if not subreddit or not niche_id:
                    return Response.json({"error": "subreddit and niche_id required"}, status=400, headers=_cors_headers())

                # PullPush only has archived data up to ~June 2023 (when Pushshift shut down).
                # Searching without a `before` cap starts from today and finds nothing in the
                # dead zone. We default the initial cursor to the last reliable date so the very
                # first batch lands inside the archive.
                PUSHSHIFT_END = 1_688_000_000  # 2023-06-29 UTC

                # Use the provided cursor, or fall back to the archive end date.
                effective_before = int(before_cursor) if before_cursor is not None else PUSHSHIFT_END

                # Always include `before` so PullPush paginates correctly.
                pp_params = (
                    f"subreddit={subreddit}&size=100"
                    f"&sort_type=created_utc&sort=desc"
                    f"&before={effective_before}"
                )
                pp_url = f"https://api.pullpush.io/reddit/search/submission/?{pp_params}"

                pp_resp = await _fetch(pp_url, headers={"User-Agent": "PainPointer/1.0"})
                if int(pp_resp.status) != 200:
                    return Response.json({"error": f"PullPush error {int(pp_resp.status)}"}, status=502, headers=_cors_headers())

                pp_json = await pp_resp.json()
                pp_data = pp_json.to_py() if hasattr(pp_json, "to_py") else {}
                posts = pp_data.get("data", []) or []

                stored = 0
                next_before = None

                for post in posts:
                    post_id = str(post.get("id") or "")
                    if not post_id:
                        continue
                    title        = (post.get("title") or "")[:1000]
                    selftext     = (post.get("selftext") or "")[:5000]
                    score        = int(post.get("score") or 0)
                    num_comments = int(post.get("num_comments") or 0)
                    created_utc  = int(post.get("created_utc") or 0)
                    permalink    = post.get("permalink") or ""
                    post_url     = f"https://reddit.com{permalink}" if permalink else ""

                    result = await self.env.DB.prepare(
                        "INSERT OR IGNORE INTO reddit_posts "
                        "(user_id, niche_id, subreddit, post_id, title, selftext, score, num_comments, created_utc, url) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
                    ).bind(user_id, niche_id, subreddit, post_id, title, selftext, score, num_comments, created_utc, post_url).run()

                    changes = getattr(result, "changes", None) or getattr(result, "rowsAffected", 0)
                    if changes and int(changes) > 0:
                        stored += 1

                    # Only advance the cursor for posts with valid timestamps.
                    # next_before ends up as the oldest (smallest) created_utc in the batch.
                    if created_utc > 0:
                        next_before = created_utc

                count_row = await self.env.DB.prepare(
                    "SELECT COUNT(*) as cnt FROM reddit_posts WHERE user_id = ? AND niche_id = ?"
                ).bind(user_id, niche_id).first()
                total = int(getattr(count_row, "cnt", 0) or 0)

                # Stop when: no posts returned, target reached, or cursor couldn't advance
                # (all posts had missing timestamps — prevents an infinite loop).
                done = len(posts) == 0 or total >= 10000 or next_before is None

                return Response.json({
                    "stored": stored,
                    "batch_size": len(posts),
                    "total": total,
                    "next_before": next_before,
                    "done": done,
                    "debug_url": pp_url,
                }, headers=_cors_headers())
            except Exception as e:
                return Response.json({"error": str(e)}, status=500, headers=_cors_headers())

        # GET /features/reddit/posts?niche_id=<id>&offset=0&limit=25
        # Returns paginated scraped posts for this user + niche.
        if path == "/features/reddit/posts" and request.method == "GET":
            payload = _auth_user(request, jwt_secret)
            if not payload:
                return Response.json({"error": "unauthorized"}, status=401, headers=_cors_headers())
            try:
                qs       = dict(parse_qs(urlparse(request.url).query))
                niche_id = (qs.get("niche_id") or [""])[0]
                offset   = int((qs.get("offset") or ["0"])[0])
                limit    = min(int((qs.get("limit") or ["25"])[0]), 100)
                user_id  = payload.get("sub")

                rows = await self.env.DB.prepare(
                    "SELECT post_id, subreddit, title, score, num_comments, created_utc, url "
                    "FROM reddit_posts WHERE user_id = ? AND niche_id = ? "
                    "ORDER BY score DESC LIMIT ? OFFSET ?"
                ).bind(user_id, niche_id, limit, offset).all()

                posts = []
                for row in (rows.results if hasattr(rows, "results") else []):
                    posts.append({
                        "id":           getattr(row, "post_id", ""),
                        "subreddit":    getattr(row, "subreddit", ""),
                        "title":        getattr(row, "title", ""),
                        "score":        getattr(row, "score", 0),
                        "num_comments": getattr(row, "num_comments", 0),
                        "created_utc":  getattr(row, "created_utc", 0),
                        "url":          getattr(row, "url", ""),
                    })

                count_row = await self.env.DB.prepare(
                    "SELECT COUNT(*) as cnt FROM reddit_posts WHERE user_id = ? AND niche_id = ?"
                ).bind(user_id, niche_id).first()
                total = int(getattr(count_row, "cnt", 0) or 0)

                return Response.json({"posts": posts, "total": total, "offset": offset, "limit": limit}, headers=_cors_headers())
            except Exception as e:
                return Response.json({"error": str(e)}, status=500, headers=_cors_headers())

        # GET /features/reddit/scrape-progress?niche_id=<id>
        # Returns the current post count for this user + niche.
        if path == "/features/reddit/scrape-progress" and request.method == "GET":
            payload = _auth_user(request, jwt_secret)
            if not payload:
                return Response.json({"error": "unauthorized"}, status=401, headers=_cors_headers())
            try:
                qs = dict(parse_qs(urlparse(request.url).query))
                niche_id = (qs.get("niche_id") or [""])[0]
                user_id  = payload.get("sub")

                count_row = await self.env.DB.prepare(
                    "SELECT COUNT(*) as cnt FROM reddit_posts WHERE user_id = ? AND niche_id = ?"
                ).bind(user_id, niche_id).first()
                total = int(getattr(count_row, "cnt", 0) or 0)

                return Response.json({"count": total, "target": 10000}, headers=_cors_headers())
            except Exception as e:
                return Response.json({"error": str(e)}, status=500, headers=_cors_headers())

        # GET /features/<platform>/<feature-id>
        # Dispatches to the matching handler in backend/src/features/<platform>/
        # Must come AFTER any specific /features/... routes above.
        if path.startswith("/features/") and request.method == "GET":
            payload = _auth_user(request, jwt_secret)
            if not payload:
                return Response.json({"error": "unauthorized"}, status=401, headers=_cors_headers())
            parts = path.removeprefix("/features/").split("/", 1)
            if len(parts) == 2:
                platform, feature_slug = parts
                platform_router = feature_routers.get(platform, {})
                feature_id = f"{platform}.{feature_slug}"
                handler = platform_router.get(feature_id)
                if handler:
                    try:
                        result = await handler(request, self.env)
                        return Response.json(result, headers=_cors_headers())
                    except Exception as e:
                        return Response.json({"error": str(e)}, status=500, headers=_cors_headers())
            return Response.json({"error": "feature not found"}, status=404, headers=_cors_headers())

        # POST /admin/ingest-reddit  — called by the local scraper to store trend data
        if path == "/admin/ingest-reddit" and request.method == "POST":
            admin_secret = getattr(self.env, "ADMIN_SECRET", None)
            provided = request.headers.get("X-Admin-Secret", "")
            if not admin_secret or provided != admin_secret:
                return Response.json({"error": "forbidden"}, status=403, headers=_cors_headers())
            try:
                body = await request.json()
                subreddit = body.get("subreddit", "")
                period    = body.get("period", "30d")
                platform  = body.get("platform", "reddit")
                data_blob = json.dumps(body.get("data", {}))
                await self.env.DB.prepare(
                    "INSERT INTO reddit_trends (platform, subreddit, period, data) VALUES (?, ?, ?, ?);"
                ).bind(platform, subreddit, period, data_blob).run()
                return Response.json({"ok": True}, headers=_cors_headers())
            except Exception as e:
                return Response.json({"error": str(e)}, status=500, headers=_cors_headers())

        return Response.json({"error": "not found"}, status=404, headers=_cors_headers())
