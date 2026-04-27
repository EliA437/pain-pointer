from workers import Response, WorkerEntrypoint
import js
from pyodide.ffi import to_js
from features import routers as feature_routers

import base64
import hashlib
import hmac
import json
import math
import secrets
import time
from datetime import datetime, timedelta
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

        # POST /features/reddit/analyze-pain-points-batch
        # Body: { niche_id, batch (0-indexed), reset? }
        # Sends one batch of 200 posts to OpenAI and merges results into D1.
        if path == "/features/reddit/analyze-pain-points-batch" and request.method == "POST":
            payload = _auth_user(request, jwt_secret)
            if not payload:
                return Response.json({"error": "unauthorized"}, status=401, headers=_cors_headers())

            openai_key = getattr(self.env, "OPENAI_API_KEY", "")
            if not openai_key:
                return Response.json({"error": "OPENAI_API_KEY not configured"}, status=500, headers=_cors_headers())

            try:
                body = await request.json()
                body_py = body.to_py() if hasattr(body, "to_py") else body
                niche_id  = str(body_py.get("niche_id", ""))
                batch_num = int(body_py.get("batch", 0))
                do_reset  = bool(body_py.get("reset", False))
                user_id   = payload.get("sub")

                if not niche_id:
                    return Response.json({"error": "niche_id required"}, status=400, headers=_cors_headers())

                BATCH_SIZE = 100

                count_row = await self.env.DB.prepare(
                    "SELECT COUNT(*) as cnt FROM reddit_posts WHERE user_id = ? AND niche_id = ?"
                ).bind(user_id, niche_id).first()
                total_posts = int(getattr(count_row, "cnt", 0) or 0)

                if total_posts == 0:
                    return Response.json({"error": "No posts found. Collect Reddit posts first."}, status=400, headers=_cors_headers())

                total_batches = math.ceil(total_posts / BATCH_SIZE)

                if do_reset and batch_num == 0:
                    await self.env.DB.prepare(
                        "DELETE FROM reddit_pain_analyses WHERE user_id = ? AND niche_id = ?"
                    ).bind(user_id, niche_id).run()

                await self.env.DB.prepare(
                    "INSERT OR IGNORE INTO reddit_pain_analyses "
                    "(user_id, niche_id, total_posts, analyzed_posts, results, status) "
                    "VALUES (?, ?, ?, 0, '[]', 'running')"
                ).bind(user_id, niche_id, total_posts).run()

                offset = batch_num * BATCH_SIZE
                rows = await self.env.DB.prepare(
                    "SELECT title FROM reddit_posts "
                    "WHERE user_id = ? AND niche_id = ? "
                    "ORDER BY score DESC LIMIT ? OFFSET ?"
                ).bind(user_id, niche_id, BATCH_SIZE, offset).all()

                posts = []
                for row in (rows.results if hasattr(rows, "results") else []):
                    title = (getattr(row, "title", "") or "").strip()
                    if title:
                        posts.append(title)

                if not posts:
                    await self.env.DB.prepare(
                        "UPDATE reddit_pain_analyses SET status = 'complete', updated_at = CURRENT_TIMESTAMP "
                        "WHERE user_id = ? AND niche_id = ?"
                    ).bind(user_id, niche_id).run()
                    return Response.json({"done": True, "batch": batch_num, "total_batches": total_batches,
                                          "analyzed_posts": total_posts, "total_posts": total_posts},
                                         headers=_cors_headers())

                post_lines = "\n".join(f"{i+1}. {t}" for i, t in enumerate(posts))

                prompt = (
                    f"Analyze these {len(posts)} Reddit post titles and identify distinct pain points. Group similar problems together.\n\n"
                    f'Return a JSON object with a single key "pain_points" whose value is an array. Each element must have exactly:\n'
                    f'- "pain_point": string, max 6 words\n'
                    f'- "severity": integer 1-10\n'
                    f'- "count": integer, how many titles involve this pain point\n'
                    f'- "category": one of: Frustration, How-To Request, Broken/Not Working, Feature Request, Complaint, Cost/Value, Other\n'
                    f'- "example_title": one representative title from the list\n\n'
                    f"Titles:\n{post_lines}"
                )

                oai_payload = {
                    "model": "gpt-4o-mini",
                    "messages": [
                        {"role": "system", "content": "You analyze Reddit post titles for pain points. Always respond with valid JSON."},
                        {"role": "user",   "content": prompt},
                    ],
                    "response_format": {"type": "json_object"},
                    "temperature": 0.2,
                    "max_tokens": 2000,
                }

                oai_resp = await _fetch(
                    "https://api.openai.com/v1/chat/completions",
                    method="POST",
                    headers={
                        "Content-Type":  "application/json",
                        "Authorization": f"Bearer {openai_key}",
                    },
                    body=json.dumps(oai_payload),
                )

                if int(oai_resp.status) != 200:
                    err_text = await oai_resp.text()
                    return Response.json({"error": f"OpenAI error {int(oai_resp.status)}: {err_text[:300]}"}, status=502, headers=_cors_headers())

                oai_json = await oai_resp.json()
                oai_data = oai_json.to_py() if hasattr(oai_json, "to_py") else {}

                content = ""
                try:
                    content = oai_data["choices"][0]["message"]["content"].strip()
                    parsed = json.loads(content)
                    # Unwrap {"pain_points": [...]} envelope
                    if isinstance(parsed, dict):
                        new_points = parsed.get("pain_points") or []
                    elif isinstance(parsed, list):
                        new_points = parsed
                    else:
                        new_points = []
                except Exception as e:
                    return Response.json({"error": f"Failed to parse AI response: {str(e)}", "raw": content[:300]}, status=500, headers=_cors_headers())

                analysis_row = await self.env.DB.prepare(
                    "SELECT results, analyzed_posts FROM reddit_pain_analyses WHERE user_id = ? AND niche_id = ?"
                ).bind(user_id, niche_id).first()

                existing_results = []
                existing_analyzed = 0
                if analysis_row:
                    try:
                        row_py = analysis_row.to_py() if hasattr(analysis_row, "to_py") else {}
                        existing_results = json.loads(row_py.get("results") or "[]")
                        existing_analyzed = int(row_py.get("analyzed_posts") or 0)
                    except Exception:
                        existing_results = []

                merged = {p["pain_point"].lower(): dict(p) for p in existing_results if isinstance(p, dict)}
                for np in new_points:
                    if not isinstance(np, dict) or not np.get("pain_point"):
                        continue
                    key = str(np["pain_point"]).lower()
                    if key in merged:
                        ep = merged[key]
                        total_c = ep["count"] + int(np.get("count") or 1)
                        avg_sev = round(
                            (ep["severity"] * ep["count"] + float(np.get("severity") or 5) * int(np.get("count") or 1)) / total_c, 1
                        )
                        merged[key] = {**ep, "count": total_c, "severity": avg_sev}
                    else:
                        merged[key] = {
                            "pain_point":    str(np.get("pain_point", "")),
                            "severity":      float(np.get("severity") or 5),
                            "count":         int(np.get("count") or 1),
                            "category":      str(np.get("category") or "Other"),
                            "example_title": str(np.get("example_title") or ""),
                        }

                sorted_results = sorted(merged.values(), key=lambda x: x["count"] * x["severity"], reverse=True)
                new_analyzed = existing_analyzed + len(posts)
                done = batch_num >= total_batches - 1
                new_status = "complete" if done else "running"

                await self.env.DB.prepare(
                    "UPDATE reddit_pain_analyses "
                    "SET results = ?, analyzed_posts = ?, status = ?, total_posts = ?, updated_at = CURRENT_TIMESTAMP "
                    "WHERE user_id = ? AND niche_id = ?"
                ).bind(json.dumps(sorted_results), new_analyzed, new_status, total_posts, user_id, niche_id).run()

                return Response.json({
                    "done":            done,
                    "batch":           batch_num,
                    "total_batches":   total_batches,
                    "analyzed_posts":  new_analyzed,
                    "total_posts":     total_posts,
                    "pain_points_found": len(sorted_results),
                }, headers=_cors_headers())

            except Exception as e:
                return Response.json({"error": str(e)}, status=500, headers=_cors_headers())

        # GET /features/reddit/pain-analysis?niche_id=X
        # Returns the current saved pain point analysis for this user + niche.
        if path == "/features/reddit/pain-analysis" and request.method == "GET":
            payload = _auth_user(request, jwt_secret)
            if not payload:
                return Response.json({"error": "unauthorized"}, status=401, headers=_cors_headers())
            try:
                qs       = dict(parse_qs(urlparse(request.url).query))
                niche_id = (qs.get("niche_id") or [""])[0]
                user_id  = payload.get("sub")

                row = await self.env.DB.prepare(
                    "SELECT status, total_posts, analyzed_posts, results FROM reddit_pain_analyses "
                    "WHERE user_id = ? AND niche_id = ?"
                ).bind(user_id, niche_id).first()

                if not row:
                    return Response.json({"status": "none", "results": [], "analyzed_posts": 0, "total_posts": 0}, headers=_cors_headers())

                row_py = row.to_py() if hasattr(row, "to_py") else {}
                try:
                    results = json.loads(row_py.get("results") or "[]")
                except Exception:
                    results = []

                return Response.json({
                    "status":         row_py.get("status", "none"),
                    "total_posts":    row_py.get("total_posts", 0),
                    "analyzed_posts": row_py.get("analyzed_posts", 0),
                    "results":        results,
                }, headers=_cors_headers())
            except Exception as e:
                return Response.json({"error": str(e)}, status=500, headers=_cors_headers())

        # POST /features/reddit/painpoint-over-time
        # Body: { niche_id, pain_point, range: "week" | "month" | "year" }
        # Returns line-graph ready bucketed mention counts of the selected pain point.
        if path == "/features/reddit/painpoint-over-time" and request.method == "POST":
            payload = _auth_user(request, jwt_secret)
            if not payload:
                return Response.json({"error": "unauthorized"}, status=401, headers=_cors_headers())
            try:
                body = await request.json()
                body_py = body.to_py() if hasattr(body, "to_py") else body
                niche_id = str(body_py.get("niche_id", "")).strip()
                selected_pain_point = str(body_py.get("pain_point", "")).strip()
                range_key = str(body_py.get("range", "year")).strip().lower()
                user_id = payload.get("sub")

                if not niche_id:
                    return Response.json({"error": "niche_id required"}, status=400, headers=_cors_headers())

                if range_key not in {"week", "month", "year"}:
                    range_key = "year"

                # Load available pain points from existing analysis so frontend can show a selector.
                analysis_row = await self.env.DB.prepare(
                    "SELECT results FROM reddit_pain_analyses WHERE user_id = ? AND niche_id = ?"
                ).bind(user_id, niche_id).first()

                if not analysis_row:
                    return Response.json({"error": "No analysis found. Run pain point analysis first."}, status=404, headers=_cors_headers())

                analysis_py = analysis_row.to_py() if hasattr(analysis_row, "to_py") else {}
                try:
                    pain_results = json.loads(analysis_py.get("results") or "[]")
                except Exception:
                    pain_results = []

                pain_points = [
                    str(p.get("pain_point", "")).strip()
                    for p in pain_results
                    if isinstance(p, dict) and str(p.get("pain_point", "")).strip()
                ]
                if not pain_points:
                    return Response.json({"error": "No pain points found in analysis."}, status=400, headers=_cors_headers())

                if not selected_pain_point:
                    selected_pain_point = pain_points[0]

                # Time-bucket setup
                # Anchor to the most recent post we have for this niche instead of wall-clock "now".
                # PullPush archive data can be historical, so using datetime.utcnow() often yields all-zero charts.
                max_row = await self.env.DB.prepare(
                    "SELECT MAX(created_utc) AS max_created FROM reddit_posts WHERE user_id = ? AND niche_id = ?"
                ).bind(user_id, niche_id).first()
                max_created = int(getattr(max_row, "max_created", 0) or 0) if max_row else 0
                anchor_dt = datetime.utcfromtimestamp(max_created) if max_created > 0 else datetime.utcnow()

                if range_key == "week":
                    end_day = datetime(anchor_dt.year, anchor_dt.month, anchor_dt.day)
                    start_dt = end_day - timedelta(days=6)
                    bucket_fmt = "%Y-%m-%d"
                    labels = [(start_dt + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(7)]  # 7 daily buckets
                elif range_key == "month":
                    end_day = datetime(anchor_dt.year, anchor_dt.month, anchor_dt.day)
                    start_dt = end_day - timedelta(days=29)
                    bucket_fmt = "%Y-%m-%d"
                    labels = [(start_dt + timedelta(days=i)).strftime("%Y-%m-%d") for i in range(30)]  # 30 daily buckets
                else:  # year
                    # Current month + previous 11 months
                    y = anchor_dt.year
                    m = anchor_dt.month
                    month_pairs = []
                    for _ in range(12):
                        month_pairs.append((y, m))
                        m -= 1
                        if m == 0:
                            m = 12
                            y -= 1
                    month_pairs.reverse()
                    labels = [f"{yy:04d}-{mm:02d}" for yy, mm in month_pairs]
                    first_y, first_m = month_pairs[0]
                    start_dt = datetime(first_y, first_m, 1)
                    bucket_fmt = "%Y-%m"

                start_utc = int(start_dt.timestamp())

                # Mention matching rule:
                # - split selected pain point into meaningful tokens
                # - require all tokens to be present in title/selftext
                base_text = "LOWER(COALESCE(title, '') || ' ' || COALESCE(selftext, ''))"
                tokens = [t for t in selected_pain_point.lower().replace("/", " ").split() if len(t) >= 3]
                if not tokens:
                    tokens = [selected_pain_point.lower()]

                like_filters = " AND ".join([f"{base_text} LIKE ?" for _ in tokens])
                sql = (
                    f"SELECT strftime('{bucket_fmt}', created_utc, 'unixepoch') AS bucket, COUNT(*) AS cnt "
                    "FROM reddit_posts "
                    "WHERE user_id = ? AND niche_id = ? AND created_utc >= ? "
                    f"AND {like_filters} "
                    "GROUP BY bucket ORDER BY bucket ASC"
                )
                params = [user_id, niche_id, start_utc] + [f"%{t}%" for t in tokens]
                bound = self.env.DB.prepare(sql).bind(*params)
                rows = await bound.all()

                raw = rows.results if hasattr(rows, "results") else []
                count_by_bucket = {}
                for row in raw:
                    key = str(getattr(row, "bucket", "") or "")
                    count_by_bucket[key] = int(getattr(row, "cnt", 0) or 0)

                series = [{"x": label, "y": int(count_by_bucket.get(label, 0))} for label in labels]

                # If strict "all tokens" matching yields no signal, relax to "any token"
                # so switching pain points still produces useful graph variation.
                if sum(p["y"] for p in series) == 0 and len(tokens) > 1:
                    or_filters = " OR ".join([f"{base_text} LIKE ?" for _ in tokens])
                    relaxed_sql = (
                        f"SELECT strftime('{bucket_fmt}', created_utc, 'unixepoch') AS bucket, COUNT(*) AS cnt "
                        "FROM reddit_posts "
                        "WHERE user_id = ? AND niche_id = ? AND created_utc >= ? "
                        f"AND ({or_filters}) "
                        "GROUP BY bucket ORDER BY bucket ASC"
                    )
                    relaxed_params = [user_id, niche_id, start_utc] + [f"%{t}%" for t in tokens]
                    relaxed_rows = await self.env.DB.prepare(relaxed_sql).bind(*relaxed_params).all()
                    relaxed_raw = relaxed_rows.results if hasattr(relaxed_rows, "results") else []
                    relaxed_count_by_bucket = {}
                    for row in relaxed_raw:
                        key = str(getattr(row, "bucket", "") or "")
                        relaxed_count_by_bucket[key] = int(getattr(row, "cnt", 0) or 0)
                    series = [{"x": label, "y": int(relaxed_count_by_bucket.get(label, 0))} for label in labels]

                return Response.json({
                    "range": range_key,
                    "pain_point": selected_pain_point,
                    "pain_points": pain_points[:100],
                    "series": series,
                    "anchor_utc": int(anchor_dt.timestamp()),
                }, headers=_cors_headers())
            except Exception as e:
                return Response.json({"error": str(e)}, status=500, headers=_cors_headers())

        # POST /features/reddit/geo-distribution
        # Body: { niche_id, pain_point, range: "week" | "month" | "year" }
        # Returns inferred geographic distribution for posts mentioning a pain point.
        if path == "/features/reddit/geo-distribution" and request.method == "POST":
            payload = _auth_user(request, jwt_secret)
            if not payload:
                return Response.json({"error": "unauthorized"}, status=401, headers=_cors_headers())
            try:
                body = await request.json()
                body_py = body.to_py() if hasattr(body, "to_py") else body
                niche_id = str(body_py.get("niche_id", "")).strip()
                selected_pain_point = str(body_py.get("pain_point", "")).strip()
                range_key = str(body_py.get("range", "year")).strip().lower()
                user_id = payload.get("sub")

                if not niche_id:
                    return Response.json({"error": "niche_id required"}, status=400, headers=_cors_headers())
                if range_key not in {"week", "month", "year"}:
                    range_key = "year"

                # Pull candidate pain points from saved analysis.
                analysis_row = await self.env.DB.prepare(
                    "SELECT results FROM reddit_pain_analyses WHERE user_id = ? AND niche_id = ?"
                ).bind(user_id, niche_id).first()
                if not analysis_row:
                    return Response.json({"error": "No analysis found. Run pain point analysis first."}, status=404, headers=_cors_headers())

                analysis_py = analysis_row.to_py() if hasattr(analysis_row, "to_py") else {}
                try:
                    pain_results = json.loads(analysis_py.get("results") or "[]")
                except Exception:
                    pain_results = []

                pain_points = [
                    str(p.get("pain_point", "")).strip()
                    for p in pain_results
                    if isinstance(p, dict) and str(p.get("pain_point", "")).strip()
                ]
                if not pain_points:
                    return Response.json({"error": "No pain points found in analysis."}, status=400, headers=_cors_headers())
                if not selected_pain_point:
                    selected_pain_point = pain_points[0]

                # Range setup anchored to latest post timestamp.
                max_row = await self.env.DB.prepare(
                    "SELECT MAX(created_utc) AS max_created FROM reddit_posts WHERE user_id = ? AND niche_id = ?"
                ).bind(user_id, niche_id).first()
                max_created = int(getattr(max_row, "max_created", 0) or 0) if max_row else 0
                anchor_dt = datetime.utcfromtimestamp(max_created) if max_created > 0 else datetime.utcnow()
                if range_key == "week":
                    start_dt = datetime(anchor_dt.year, anchor_dt.month, anchor_dt.day) - timedelta(days=6)
                elif range_key == "month":
                    start_dt = datetime(anchor_dt.year, anchor_dt.month, anchor_dt.day) - timedelta(days=29)
                else:
                    y = anchor_dt.year
                    m = anchor_dt.month
                    for _ in range(11):
                        m -= 1
                        if m == 0:
                            m = 12
                            y -= 1
                    start_dt = datetime(y, m, 1)
                start_utc = int(start_dt.timestamp())

                base_text = "LOWER(COALESCE(title, '') || ' ' || COALESCE(selftext, ''))"
                tokens = [t for t in selected_pain_point.lower().replace("/", " ").split() if len(t) >= 3]
                if not tokens:
                    tokens = [selected_pain_point.lower()]

                like_filters = " AND ".join([f"{base_text} LIKE ?" for _ in tokens])
                sql = (
                    "SELECT subreddit, title, selftext FROM reddit_posts "
                    "WHERE user_id = ? AND niche_id = ? AND created_utc >= ? "
                    f"AND {like_filters}"
                )
                params = [user_id, niche_id, start_utc] + [f"%{t}%" for t in tokens]
                rows = await self.env.DB.prepare(sql).bind(*params).all()
                posts = rows.results if hasattr(rows, "results") else []

                # Relax match if strict query produced no rows.
                if len(posts) == 0 and len(tokens) > 1:
                    or_filters = " OR ".join([f"{base_text} LIKE ?" for _ in tokens])
                    relaxed_sql = (
                        "SELECT subreddit, title, selftext FROM reddit_posts "
                        "WHERE user_id = ? AND niche_id = ? AND created_utc >= ? "
                        f"AND ({or_filters})"
                    )
                    relaxed_params = [user_id, niche_id, start_utc] + [f"%{t}%" for t in tokens]
                    relaxed_rows = await self.env.DB.prepare(relaxed_sql).bind(*relaxed_params).all()
                    posts = relaxed_rows.results if hasattr(relaxed_rows, "results") else []

                # Country centroids
                country_centroids = {
                    "US": (39.8, -98.6), "CA": (56.1, -106.3), "GB": (55.0, -3.5), "IE": (53.4, -8.0),
                    "AU": (-25.3, 133.8), "NZ": (-41.0, 174.0), "IN": (22.9, 79.0), "PK": (30.4, 69.3),
                    "DE": (51.2, 10.4), "FR": (46.2, 2.2), "ES": (40.4, -3.7), "IT": (41.9, 12.5),
                    "NL": (52.1, 5.3), "SE": (60.1, 18.6), "NO": (60.5, 8.5), "BR": (-14.2, -51.9),
                    "MX": (23.6, -102.5), "AR": (-38.4, -63.6), "CL": (-35.7, -71.5), "JP": (36.2, 138.2),
                    "KR": (36.5, 127.9), "CN": (35.8, 104.1), "SG": (1.35, 103.8), "AE": (24.3, 54.3),
                    "ZA": (-30.6, 22.9), "NG": (9.1, 8.7), "KE": (0.0, 37.9), "PH": (12.9, 122.8),
                }

                # City centroids (v1 curated; inferred from subreddit/text mentions)
                city_centroids = {
                    "new_york": ("New York, US", "US", 40.7128, -74.0060),
                    "los_angeles": ("Los Angeles, US", "US", 34.0522, -118.2437),
                    "chicago": ("Chicago, US", "US", 41.8781, -87.6298),
                    "san_francisco": ("San Francisco, US", "US", 37.7749, -122.4194),
                    "seattle": ("Seattle, US", "US", 47.6062, -122.3321),
                    "austin": ("Austin, US", "US", 30.2672, -97.7431),
                    "miami": ("Miami, US", "US", 25.7617, -80.1918),
                    "toronto": ("Toronto, CA", "CA", 43.6532, -79.3832),
                    "vancouver": ("Vancouver, CA", "CA", 49.2827, -123.1207),
                    "montreal": ("Montreal, CA", "CA", 45.5019, -73.5674),
                    "london": ("London, GB", "GB", 51.5074, -0.1278),
                    "manchester": ("Manchester, GB", "GB", 53.4808, -2.2426),
                    "dublin": ("Dublin, IE", "IE", 53.3498, -6.2603),
                    "sydney": ("Sydney, AU", "AU", -33.8688, 151.2093),
                    "melbourne": ("Melbourne, AU", "AU", -37.8136, 144.9631),
                    "auckland": ("Auckland, NZ", "NZ", -36.8509, 174.7645),
                    "mumbai": ("Mumbai, IN", "IN", 19.0760, 72.8777),
                    "delhi": ("Delhi, IN", "IN", 28.6139, 77.2090),
                    "bangalore": ("Bengaluru, IN", "IN", 12.9716, 77.5946),
                    "berlin": ("Berlin, DE", "DE", 52.5200, 13.4050),
                    "paris": ("Paris, FR", "FR", 48.8566, 2.3522),
                    "madrid": ("Madrid, ES", "ES", 40.4168, -3.7038),
                    "rome": ("Rome, IT", "IT", 41.9028, 12.4964),
                    "amsterdam": ("Amsterdam, NL", "NL", 52.3676, 4.9041),
                    "stockholm": ("Stockholm, SE", "SE", 59.3293, 18.0686),
                    "oslo": ("Oslo, NO", "NO", 59.9139, 10.7522),
                    "sao_paulo": ("Sao Paulo, BR", "BR", -23.5505, -46.6333),
                    "mexico_city": ("Mexico City, MX", "MX", 19.4326, -99.1332),
                    "buenos_aires": ("Buenos Aires, AR", "AR", -34.6037, -58.3816),
                    "santiago": ("Santiago, CL", "CL", -33.4489, -70.6693),
                    "tokyo": ("Tokyo, JP", "JP", 35.6762, 139.6503),
                    "seoul": ("Seoul, KR", "KR", 37.5665, 126.9780),
                    "beijing": ("Beijing, CN", "CN", 39.9042, 116.4074),
                    "singapore_city": ("Singapore, SG", "SG", 1.3521, 103.8198),
                    "dubai": ("Dubai, AE", "AE", 25.2048, 55.2708),
                    "cape_town": ("Cape Town, ZA", "ZA", -33.9249, 18.4241),
                    "lagos": ("Lagos, NG", "NG", 6.5244, 3.3792),
                    "nairobi": ("Nairobi, KE", "KE", -1.2921, 36.8219),
                    "manila": ("Manila, PH", "PH", 14.5995, 120.9842),
                }

                keyword_to_city = [
                    ("new york", "new_york"), ("nyc", "new_york"),
                    ("los angeles", "los_angeles"), ("la ", "los_angeles"),
                    ("chicago", "chicago"), ("san francisco", "san_francisco"), ("sf ", "san_francisco"),
                    ("seattle", "seattle"), ("austin", "austin"), ("miami", "miami"),
                    ("toronto", "toronto"), ("vancouver", "vancouver"), ("montreal", "montreal"),
                    ("london", "london"), ("manchester", "manchester"), ("dublin", "dublin"),
                    ("sydney", "sydney"), ("melbourne", "melbourne"), ("auckland", "auckland"),
                    ("mumbai", "mumbai"), ("delhi", "delhi"), ("bangalore", "bangalore"), ("bengaluru", "bangalore"),
                    ("berlin", "berlin"), ("paris", "paris"), ("madrid", "madrid"), ("rome", "rome"),
                    ("amsterdam", "amsterdam"), ("stockholm", "stockholm"), ("oslo", "oslo"),
                    ("sao paulo", "sao_paulo"), ("mexico city", "mexico_city"),
                    ("buenos aires", "buenos_aires"), ("santiago", "santiago"),
                    ("tokyo", "tokyo"), ("seoul", "seoul"), ("beijing", "beijing"),
                    ("singapore", "singapore_city"), ("dubai", "dubai"),
                    ("cape town", "cape_town"), ("lagos", "lagos"), ("nairobi", "nairobi"), ("manila", "manila"),
                ]

                keyword_to_country = [
                    ("united states", "US"), ("usa", "US"), ("u.s.", "US"), ("america", "US"),
                    ("canada", "CA"), ("united kingdom", "GB"), ("uk", "GB"), ("britain", "GB"), ("england", "GB"),
                    ("ireland", "IE"), ("australia", "AU"), ("new zealand", "NZ"),
                    ("india", "IN"), ("pakistan", "PK"), ("germany", "DE"), ("france", "FR"),
                    ("spain", "ES"), ("italy", "IT"), ("netherlands", "NL"), ("sweden", "SE"), ("norway", "NO"),
                    ("brazil", "BR"), ("mexico", "MX"), ("argentina", "AR"), ("chile", "CL"),
                    ("japan", "JP"), ("korea", "KR"), ("china", "CN"), ("singapore", "SG"),
                    ("uae", "AE"), ("south africa", "ZA"), ("nigeria", "NG"), ("kenya", "KE"), ("philippines", "PH"),
                ]

                subreddit_to_city = {
                    "nyc": "new_york", "losangeles": "los_angeles", "chicago": "chicago", "sanfrancisco": "san_francisco",
                    "seattle": "seattle", "austin": "austin", "miami": "miami", "toronto": "toronto",
                    "vancouver": "vancouver", "london": "london", "dublin": "dublin", "sydney": "sydney",
                    "melbourne": "melbourne", "tokyo": "tokyo", "singapore": "singapore_city", "dubai": "dubai",
                }
                subreddit_to_country = {
                    "realestate": "US", "canada": "CA", "australia": "AU", "unitedkingdom": "GB",
                    "ukpersonalfinance": "GB", "ireland": "IE", "india": "IN", "europe": "DE", "japan": "JP",
                }

                def infer_location(subreddit: str, title: str, selftext: str) -> Optional[Dict[str, Any]]:
                    sub_l = (subreddit or "").lower()
                    text = f"{sub_l} {(title or '').lower()} {(selftext or '').lower()}"

                    # Highest confidence: location subreddit maps directly to city
                    if sub_l in subreddit_to_city and subreddit_to_city[sub_l] in city_centroids:
                        city_key = subreddit_to_city[sub_l]
                        city_name, cc, lat, lng = city_centroids[city_key]
                        return {"code": city_key, "name": city_name, "country_code": cc, "lat": lat, "lng": lng, "granularity": "city", "confidence": 0.92}

                    # Medium confidence: explicit city keyword in text
                    for kw, city_key in keyword_to_city:
                        if kw in text and city_key in city_centroids:
                            city_name, cc, lat, lng = city_centroids[city_key]
                            return {"code": city_key, "name": city_name, "country_code": cc, "lat": lat, "lng": lng, "granularity": "city", "confidence": 0.78}

                    # Lower confidence: country-level inference
                    if sub_l in subreddit_to_country and subreddit_to_country[sub_l] in country_centroids:
                        cc = subreddit_to_country[sub_l]
                        lat, lng = country_centroids[cc]
                        return {"code": cc, "name": cc, "country_code": cc, "lat": lat, "lng": lng, "granularity": "country", "confidence": 0.62}
                    for kw, cc in keyword_to_country:
                        if kw in text and cc in country_centroids:
                            lat, lng = country_centroids[cc]
                            return {"code": cc, "name": cc, "country_code": cc, "lat": lat, "lng": lng, "granularity": "country", "confidence": 0.55}
                    return None

                counts: Dict[str, Dict[str, Any]] = {}
                unmatched = 0
                for row in posts:
                    sub = str(getattr(row, "subreddit", "") or "")
                    ttl = str(getattr(row, "title", "") or "")
                    txt = str(getattr(row, "selftext", "") or "")
                    loc = infer_location(sub, ttl, txt)
                    if not loc:
                        unmatched += 1
                        continue
                    key = f"{loc['granularity']}:{loc['code']}"
                    if key not in counts:
                        counts[key] = {**loc, "count": 0}
                    counts[key]["count"] += 1

                points = []
                for item in sorted(counts.values(), key=lambda kv: kv["count"], reverse=True):
                    cnt = int(item["count"])
                    label = f"{item['name']} ({item['granularity']}, conf {int(float(item['confidence']) * 100)}%): {cnt} posts"
                    points.append({
                        "location_code": item["code"],
                        "location_name": item["name"],
                        "country_code": item["country_code"],
                        "granularity": item["granularity"],
                        "confidence": float(item["confidence"]),
                        "lat": float(item["lat"]),
                        "lng": float(item["lng"]),
                        "count": cnt,
                        "label": label,
                    })

                return Response.json({
                    "range": range_key,
                    "pain_point": selected_pain_point,
                    "pain_points": pain_points[:100],
                    "points": points[:100],
                    "matched_posts": int(sum(int(v.get("count", 0)) for v in counts.values())),
                    "unmatched_posts": int(unmatched),
                    "anchor_utc": int(anchor_dt.timestamp()),
                }, headers=_cors_headers())
            except Exception as e:
                return Response.json({"error": str(e)}, status=500, headers=_cors_headers())

        # POST /features/reddit/pain-analysis-chart
        # Body: { niche_id, chart_type: "impact_bar" | "scatter" | "category_bar" | "severity_dist" }
        # Uses matplotlib (Pyodide) to generate a PNG chart and return it as base64.
        if path == "/features/reddit/pain-analysis-chart" and request.method == "POST":
            payload = _auth_user(request, jwt_secret)
            if not payload:
                return Response.json({"error": "unauthorized"}, status=401, headers=_cors_headers())
            try:
                body = await request.json()
                body_py = body.to_py() if hasattr(body, "to_py") else body
                niche_id   = str(body_py.get("niche_id", ""))
                chart_type = str(body_py.get("chart_type", "impact_bar"))
                user_id    = payload.get("sub")

                row = await self.env.DB.prepare(
                    "SELECT results FROM reddit_pain_analyses WHERE user_id = ? AND niche_id = ?"
                ).bind(user_id, niche_id).first()
                if not row:
                    return Response.json({"error": "No analysis found. Run analysis first."}, status=404, headers=_cors_headers())

                row_py = row.to_py() if hasattr(row, "to_py") else {}
                try:
                    data = json.loads(row_py.get("results") or "[]")
                except Exception:
                    data = []

                if not data:
                    return Response.json({"error": "No pain points in analysis."}, status=400, headers=_cors_headers())

                import matplotlib
                matplotlib.use("Agg")
                import matplotlib.pyplot as plt
                import io, base64
                from collections import defaultdict

                # ── Palette ──────────────────────────────────────
                BG     = "#ffffff"
                GRID   = "#eeeeee"
                TEXT   = "#1a1a2e"
                MUTED  = "#888888"
                C_GREEN  = "#48c78e"
                C_YELLOW = "#f0c060"
                C_ORANGE = "#ff7f50"
                C_RED    = "#e05b5b"
                ACCENT   = "#ff4500"

                def sev_color(s):
                    if s <= 3: return C_GREEN
                    if s <= 6: return C_YELLOW
                    if s <= 8: return C_ORANGE
                    return C_RED

                def base_style(fig, ax):
                    fig.patch.set_facecolor(BG)
                    ax.set_facecolor(BG)
                    ax.tick_params(colors=TEXT, labelsize=9)
                    for spine in ax.spines.values():
                        spine.set_edgecolor(GRID)
                    ax.set_axisbelow(True)

                # ── Chart 1: Impact Bar ───────────────────────────
                if chart_type == "impact_bar":
                    top    = data[:15]
                    names  = [p["pain_point"].title()[:30] for p in top]
                    scores = [p["count"] * p["severity"] for p in top]
                    colors = [sev_color(p["severity"]) for p in top]

                    fig, ax = plt.subplots(figsize=(9, max(5, len(top) * 0.45)))
                    base_style(fig, ax)
                    bars = ax.barh(range(len(names)), scores, color=colors, height=0.6, zorder=2)
                    ax.set_yticks(range(len(names)))
                    ax.set_yticklabels(names, fontsize=9, color=TEXT)
                    ax.invert_yaxis()
                    ax.set_xlabel("Impact Score  (posts × severity)", fontsize=9, color=MUTED)
                    ax.set_title("Top Pain Points by Impact", fontsize=13, fontweight="bold", color=TEXT, pad=14)
                    ax.xaxis.grid(True, color=GRID, linewidth=0.8)
                    ax.xaxis.set_tick_params(labelcolor=TEXT)
                    max_s = max(scores) if scores else 1
                    for bar, score in zip(bars, scores):
                        ax.text(bar.get_width() + max_s * 0.01, bar.get_y() + bar.get_height() / 2,
                                f"{score:.0f}", va="center", fontsize=8, color=TEXT)
                    plt.tight_layout()

                # ── Chart 2: Frequency vs Severity Scatter ────────
                elif chart_type == "scatter":
                    counts = [p["count"]    for p in data]
                    sevs   = [p["severity"] for p in data]
                    colors = [sev_color(s)  for s in sevs]
                    sizes  = [max(c * 10, 40) for c in counts]

                    fig, ax = plt.subplots(figsize=(9, 6))
                    base_style(fig, ax)
                    ax.scatter(counts, sevs, s=sizes, c=colors, alpha=0.78,
                               edgecolors="white", linewidths=0.6, zorder=2)
                    ax.grid(True, color=GRID, linewidth=0.8)
                    # label the top-10 by impact
                    for p in sorted(data, key=lambda x: x["count"] * x["severity"], reverse=True)[:10]:
                        ax.annotate(p["pain_point"].title()[:22], (p["count"], p["severity"]),
                                    fontsize=7, color=TEXT, xytext=(5, 5), textcoords="offset points")
                    ax.set_xlabel("Frequency (number of posts)", fontsize=9, color=MUTED)
                    ax.set_ylabel("Severity (1–10)", fontsize=9, color=MUTED)
                    ax.set_title("Frequency vs Severity", fontsize=13, fontweight="bold", color=TEXT, pad=14)
                    ax.set_ylim(0, 11)
                    ax.yaxis.set_tick_params(labelcolor=TEXT)
                    ax.xaxis.set_tick_params(labelcolor=TEXT)
                    plt.tight_layout()

                # ── Chart 3: By Category ──────────────────────────
                elif chart_type == "category_bar":
                    cat_counts = defaultdict(int)
                    cat_sev    = defaultdict(float)
                    cat_n      = defaultdict(int)
                    for p in data:
                        c = p.get("category", "Other")
                        cat_counts[c] += p["count"]
                        cat_sev[c]    += p["severity"] * p["count"]
                        cat_n[c]      += p["count"]

                    cats     = sorted(cat_counts, key=lambda c: cat_counts[c], reverse=True)
                    posts    = [cat_counts[c] for c in cats]
                    avg_sevs = [round(cat_sev[c] / cat_n[c], 1) if cat_n[c] else 0 for c in cats]
                    colors   = [sev_color(s) for s in avg_sevs]

                    fig, ax = plt.subplots(figsize=(9, 5))
                    base_style(fig, ax)
                    bars = ax.bar(range(len(cats)), posts, color=colors, width=0.55, zorder=2)
                    ax.set_xticks(range(len(cats)))
                    ax.set_xticklabels(cats, rotation=28, ha="right", fontsize=9, color=TEXT)
                    ax.set_ylabel("Total Post Mentions", fontsize=9, color=MUTED)
                    ax.set_title("Pain Points by Category", fontsize=13, fontweight="bold", color=TEXT, pad=14)
                    ax.yaxis.grid(True, color=GRID, linewidth=0.8)
                    ax.yaxis.set_tick_params(labelcolor=TEXT)
                    max_p = max(posts) if posts else 1
                    for bar, sev in zip(bars, avg_sevs):
                        ax.text(bar.get_x() + bar.get_width() / 2, bar.get_height() + max_p * 0.01,
                                f"sev {sev}", ha="center", fontsize=7.5, color=TEXT)
                    plt.tight_layout()

                # ── Chart 4: Severity Distribution ────────────────
                elif chart_type == "severity_dist":
                    from collections import Counter
                    sev_counts = Counter(int(round(p["severity"])) for p in data)
                    xs = list(range(1, 11))
                    ys = [sev_counts.get(x, 0) for x in xs]
                    bar_colors = [sev_color(x) for x in xs]

                    fig, ax = plt.subplots(figsize=(9, 5))
                    base_style(fig, ax)
                    ax.bar(xs, ys, color=bar_colors, width=0.6, zorder=2)
                    ax.set_xticks(xs)
                    ax.set_xlabel("Severity Score", fontsize=9, color=MUTED)
                    ax.set_ylabel("Number of Pain Points", fontsize=9, color=MUTED)
                    ax.set_title("Severity Distribution", fontsize=13, fontweight="bold", color=TEXT, pad=14)
                    ax.yaxis.grid(True, color=GRID, linewidth=0.8)
                    ax.xaxis.set_tick_params(labelcolor=TEXT)
                    ax.yaxis.set_tick_params(labelcolor=TEXT)
                    for x, y in zip(xs, ys):
                        if y:
                            ax.text(x, y + max(ys) * 0.01, str(y), ha="center", fontsize=8, color=TEXT)
                    plt.tight_layout()

                else:
                    return Response.json({"error": f"Unknown chart_type: {chart_type}"}, status=400, headers=_cors_headers())

                buf = io.BytesIO()
                plt.savefig(buf, format="png", dpi=140, bbox_inches="tight", facecolor=BG)
                plt.close(fig)
                buf.seek(0)
                img_b64 = base64.b64encode(buf.read()).decode("utf-8")
                buf.close()

                return Response.json({"image": f"data:image/png;base64,{img_b64}"}, headers=_cors_headers())

            except Exception as e:
                return Response.json({"error": str(e)}, status=500, headers=_cors_headers())

        # POST /features/reddit/top-theme-today
        # Body: { niche_id, subreddits: ["entrepreneur", "startups", ...] }
        # Fetches today's hot posts from Reddit public JSON, sends titles to GPT,
        # returns top themes with severity scores and example posts.
        # Results are cached in D1 for 6 hours.
        if path == "/features/reddit/top-theme-today" and request.method == "POST":
            payload = _auth_user(request, jwt_secret)
            if not payload:
                return Response.json({"error": "unauthorized"}, status=401, headers=_cors_headers())

            openai_key = getattr(self.env, "OPENAI_API_KEY", "")
            if not openai_key:
                return Response.json({"error": "OPENAI_API_KEY not configured"}, status=500, headers=_cors_headers())

            try:
                body = await request.json()
                body_py = body.to_py() if hasattr(body, "to_py") else body
                niche_id   = str(body_py.get("niche_id", "")).strip()
                subreddits = []
                for s in (body_py.get("subreddits") or []):
                    raw = str(s).strip().lower()
                    if not raw:
                        continue
                    # NOTE: do not use .lstrip("r/"): it strips any leading 'r' chars (e.g. "realestate" -> "ealestate")
                    normalized = raw[2:] if raw.startswith("r/") else raw
                    if normalized:
                        subreddits.append(normalized)
                user_id    = payload.get("sub")
                force      = bool(body_py.get("force", False))

                if not niche_id:
                    return Response.json({"error": "niche_id required"}, status=400, headers=_cors_headers())
                if not subreddits:
                    return Response.json({"error": "subreddits required"}, status=400, headers=_cors_headers())

                SIX_HOURS = 6 * 60 * 60
                now = int(time.time())

                # ── Check cache ──────────────────────────────────
                if not force:
                    cache_row = await self.env.DB.prepare(
                        "SELECT result_json, subreddits, created_at FROM reddit_top_themes "
                        "WHERE user_id = ? AND niche_id = ? AND created_at > ? "
                        "ORDER BY created_at DESC LIMIT 1"
                    ).bind(user_id, niche_id, now - SIX_HOURS).first()

                    if cache_row:
                        cache_py = cache_row.to_py() if hasattr(cache_row, "to_py") else {}
                        try:
                            result = json.loads(cache_py.get("result_json") or "{}")
                            result["cached"] = True
                            result["created_at"] = int(cache_py.get("created_at", now))
                            return Response.json(result, headers=_cors_headers())
                        except Exception:
                            pass  # cache corrupt — fall through to fresh fetch

                # ── Fetch hot posts from Reddit public JSON ───────
                all_posts = []

                for sub in subreddits:
                    reddit_url = f"https://www.reddit.com/r/{sub}/hot.json?limit=25"
                    try:
                        reddit_resp = await _fetch(
                            reddit_url,
                            headers={"User-Agent": "PainPointer/1.0"}
                        )
                        if int(reddit_resp.status) != 200:
                            continue
                        reddit_json = await reddit_resp.json()
                        reddit_data = reddit_json.to_py() if hasattr(reddit_json, "to_py") else {}
                        posts_raw = (reddit_data.get("data") or {}).get("children") or []
                        for child in posts_raw:
                            post = (child.get("data") or {}) if isinstance(child, dict) else {}
                            title = (post.get("title") or "").strip()
                            if not title or post.get("stickied", False):
                                continue
                            permalink = str(post.get("permalink") or "")
                            url = f"https://reddit.com{permalink}" if permalink else str(post.get("url") or "")
                            all_posts.append({
                                "title": title[:300],
                                "url": url,
                                "subreddit": sub,
                            })
                    except Exception:
                        continue

                if not all_posts:
                    return Response.json({"error": "Could not fetch posts from Reddit. Try again shortly."}, status=502, headers=_cors_headers())

                # ── Build GPT prompt ─────────────────────────────
                source_posts = all_posts[:150]
                post_lines = "\n".join(f"{i+1}. [{p['subreddit']}] {p['title']}" for i, p in enumerate(source_posts))
                subreddit_list = ", ".join(f"r/{s}" for s in subreddits)

                prompt = (
                    f"These are today's hot Reddit post titles from {subreddit_list}.\n\n"
                    f"Identify the top 5 pain-point themes people are talking about today.\n"
                    f"For each theme:\n"
                    f'- "theme": short name, max 5 words\n'
                    f'- "summary": one sentence describing why people are frustrated or what they need\n'
                    f'- "severity": integer 1-10 (how much pain/urgency this represents)\n'
                    f'- "count": how many of the titles relate to this theme\n'
                    f'- "example_title": the single most representative title from the list\n'
                    f'- "source_indices": array of up to 3 integer indices pointing to the titles list above\n'
                    f'- "category": one of: Frustration, How-To Request, Broken/Not Working, Feature Request, Complaint, Cost/Value, Other\n\n'
                    f'Return a JSON object with a single key "themes" containing an array of 5 objects.\n\n'
                    f"Titles:\n{post_lines}"
                )

                oai_payload = {
                    "model": "gpt-4o-mini",
                    "messages": [
                        {"role": "system", "content": "You analyze Reddit post titles to surface pain-point themes. Always respond with valid JSON."},
                        {"role": "user",   "content": prompt},
                    ],
                    "response_format": {"type": "json_object"},
                    "temperature": 0.2,
                    "max_tokens": 1200,
                }

                oai_resp = await _fetch(
                    "https://api.openai.com/v1/chat/completions",
                    method="POST",
                    headers={
                        "Content-Type":  "application/json",
                        "Authorization": f"Bearer {openai_key}",
                    },
                    body=json.dumps(oai_payload),
                )

                if int(oai_resp.status) != 200:
                    err_text = await oai_resp.text()
                    return Response.json({"error": f"OpenAI error: {err_text[:200]}"}, status=502, headers=_cors_headers())

                oai_json = await oai_resp.json()
                oai_data = oai_json.to_py() if hasattr(oai_json, "to_py") else {}
                content = ""
                try:
                    content = oai_data["choices"][0]["message"]["content"].strip()
                    parsed = json.loads(content)
                    themes = parsed.get("themes") or []
                except Exception:
                    return Response.json({"error": "Failed to parse AI response", "raw": content[:300]}, status=500, headers=_cors_headers())

                # Attach openable post links for each theme using source_indices.
                for theme in themes:
                    if not isinstance(theme, dict):
                        continue
                    idxs = theme.get("source_indices") or []
                    related_posts = []
                    if isinstance(idxs, list):
                        for idx in idxs[:3]:
                            try:
                                i = int(idx) - 1
                            except Exception:
                                continue
                            if 0 <= i < len(source_posts):
                                related_posts.append(source_posts[i])
                    # fallback: best-effort matching by example_title
                    if not related_posts:
                        example = str(theme.get("example_title") or "").strip().lower()
                        if example:
                            for p in source_posts:
                                if example in p["title"].lower() or p["title"].lower() in example:
                                    related_posts.append(p)
                                    if len(related_posts) >= 3:
                                        break
                    theme["related_posts"] = related_posts

                result = {
                    "themes":       themes,
                    "subreddits":   subreddits,
                    "post_count":   len(all_posts),
                    "cached":       False,
                    "created_at":   now,
                }

                # ── Cache in D1 ──────────────────────────────────
                await self.env.DB.prepare(
                    "INSERT INTO reddit_top_themes (user_id, niche_id, subreddits, result_json, created_at) "
                    "VALUES (?, ?, ?, ?, ?)"
                ).bind(
                    user_id, niche_id,
                    json.dumps(subreddits),
                    json.dumps(result),
                    now,
                ).run()

                return Response.json(result, headers=_cors_headers())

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
