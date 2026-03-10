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

        # GET /features/<platform>/<feature-id>
        # Dispatches to the matching handler in backend/src/features/<platform>/
        if path.startswith("/features/") and request.method == "GET":
            payload = _auth_user(request, jwt_secret)
            if not payload:
                return Response.json({"error": "unauthorized"}, status=401, headers=_cors_headers())
            parts = path.removeprefix("/features/").split("/", 1)
            if len(parts) == 2:
                platform, feature_slug = parts
                platform_router = feature_routers.get(platform, {})
                # feature_id uses dots on the frontend (e.g. "reddit.view-top-theme")
                feature_id = f"{platform}.{feature_slug}"
                handler = platform_router.get(feature_id)
                if handler:
                    try:
                        result = await handler(request, self.env)
                        return Response.json(result, headers=_cors_headers())
                    except Exception as e:
                        return Response.json({"error": str(e)}, status=500, headers=_cors_headers())
            return Response.json({"error": "feature not found"}, status=404, headers=_cors_headers())

        return Response.json({"error": "not found"}, status=404, headers=_cors_headers())
