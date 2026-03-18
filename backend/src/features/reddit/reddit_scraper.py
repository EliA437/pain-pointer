"""
Reddit Pain Point Scraper — uses PullPush API (https://pullpush.io)
No API credentials required.

Usage:
    uv run python src/features/reddit/reddit_scraper.py --subreddit <name> [options]

Examples:
    uv run python src/features/reddit/reddit_scraper.py --subreddit fitness
    uv run python src/features/reddit/reddit_scraper.py --subreddit fitness --days 30 --size 100
    uv run python src/features/reddit/reddit_scraper.py --subreddit fitness --push

The --push flag sends results to your local backend (requires BACKEND_URL and
ADMIN_SECRET set in backend/.env).
"""

import argparse
import json
import os
import time
from collections import defaultdict
from datetime import datetime, timezone

import requests
from dotenv import load_dotenv

load_dotenv()

PULLPUSH_BASE = "https://api.pullpush.io"

# ── Pain-point keyword categories ─────────────────────────────────────────────
# Each category has a name and a list of trigger phrases.
# A post scores for a category if its title or body contains any trigger phrase.

PAIN_CATEGORIES = {
    "Frustration / Can't figure out": [
        "can't figure out", "cannot figure out", "struggling with",
        "frustrated", "frustrating", "annoying", "annoyed", "drives me crazy",
        "makes no sense", "so confusing", "confused about",
    ],
    "Seeking Help / How-to": [
        "how do i", "how do you", "how can i", "how to",
        "help with", "need help", "need advice", "anyone know how",
        "best way to", "tips for", "advice on",
    ],
    "Broken / Doesn't work": [
        "doesn't work", "does not work", "not working", "broken",
        "bug", "issue with", "problem with", "keeps failing",
        "error", "glitch", "stopped working",
    ],
    "Wish / Feature request": [
        "wish", "would be nice", "should have", "why isn't there",
        "why don't they", "why can't they", "needs to", "should be",
        "feature request", "want a way to", "hoping for",
    ],
    "Complaint / Rant": [
        "rant", "complaint", "complaining", "hate when", "hate that",
        "sick of", "tired of", "fed up", "worst part", "biggest problem",
        "my biggest gripe",
    ],
    "Cost / Value concern": [
        "too expensive", "overpriced", "not worth", "waste of money",
        "cheaper alternative", "affordable", "price is", "costs too much",
        "subscription", "fee",
    ],
}


def fetch_submissions(subreddit: str, days: int = 30, size: int = 100) -> list[dict]:
    """Fetch submissions from PullPush for the given subreddit and time window."""
    now = int(time.time())
    after = now - (days * 86400)

    params = {
        "subreddit": subreddit,
        "after": after,
        "before": now,
        "size": size,
        "sort_type": "score",
        "sort": "desc",
    }

    print(f"  Fetching up to {size} posts from r/{subreddit} (last {days} days)…")
    resp = requests.get(
        f"{PULLPUSH_BASE}/reddit/search/submission/",
        params=params,
        timeout=30,
    )
    resp.raise_for_status()
    data = resp.json()
    posts = data.get("data", [])
    print(f"  Got {len(posts)} posts.")
    return posts


def score_post(post: dict) -> dict[str, bool]:
    """Return which pain categories this post matches."""
    text = (
        (post.get("title") or "") + " " + (post.get("selftext") or "")
    ).lower()
    return {
        category: any(kw in text for kw in keywords)
        for category, keywords in PAIN_CATEGORIES.items()
    }


def analyze(posts: list[dict]) -> dict:
    """
    Group posts by pain category and build a summary.
    Returns a dict ready to be stored as JSON in D1.
    """
    categories: dict[str, list[dict]] = defaultdict(list)
    unmatched = []

    for post in posts:
        matches = score_post(post)
        matched_any = False
        for category, hit in matches.items():
            if hit:
                categories[category].append({
                    "title": post.get("title", ""),
                    "url": f"https://reddit.com{post.get('permalink', '')}",
                    "score": post.get("score", 0),
                    "num_comments": post.get("num_comments", 0),
                    "created_utc": post.get("created_utc", 0),
                })
                matched_any = True
        if not matched_any:
            unmatched.append(post.get("title", ""))

    # Sort each category by Reddit score descending, keep top 10 examples
    sorted_categories = {}
    for cat, cat_posts in sorted(
        categories.items(), key=lambda x: len(x[1]), reverse=True
    ):
        sorted_categories[cat] = {
            "count": len(cat_posts),
            "top_posts": sorted(cat_posts, key=lambda p: p["score"], reverse=True)[:10],
        }

    return {
        "scraped_at": datetime.now(timezone.utc).isoformat(),
        "total_posts_analyzed": len(posts),
        "total_matched": len(posts) - len(unmatched),
        "categories": sorted_categories,
    }


def push_to_backend(subreddit: str, days: int, result: dict) -> None:
    """POST the scraped results to the local backend for storage in D1."""
    backend_url = os.getenv("BACKEND_URL", "http://localhost:8787")
    admin_secret = os.getenv("ADMIN_SECRET", "")

    if not admin_secret:
        print("  ⚠️  ADMIN_SECRET not set in .env — skipping push.")
        return

    payload = {
        "platform": "reddit",
        "subreddit": subreddit,
        "period": f"{days}d",
        "data": result,
    }

    print(f"  Pushing to {backend_url}/admin/ingest-reddit …")
    resp = requests.post(
        f"{backend_url}/admin/ingest-reddit",
        json=payload,
        headers={"X-Admin-Secret": admin_secret},
        timeout=15,
    )

    if resp.ok:
        print(f"  ✅  Stored. Response: {resp.json()}")
    else:
        print(f"  ❌  Backend error {resp.status_code}: {resp.text}")


def save_to_file(subreddit: str, result: dict) -> str:
    """Save results to a local JSON file (fallback when not pushing)."""
    filename = f"reddit_{subreddit}_{int(time.time())}.json"
    with open(filename, "w") as f:
        json.dump(result, f, indent=2)
    return filename


def main():
    parser = argparse.ArgumentParser(
        description="Scrape Reddit pain points via PullPush and optionally push to backend."
    )
    parser.add_argument("--subreddit", required=True, help="Subreddit to scrape (no r/)")
    parser.add_argument("--days",  type=int, default=30,  help="How many days back to search (default: 30)")
    parser.add_argument("--size",  type=int, default=100, help="Max posts to fetch (max: 100)")
    parser.add_argument("--push",  action="store_true",   help="Push results to local backend")
    args = parser.parse_args()

    print(f"\n🔍  Scraping r/{args.subreddit} (last {args.days} days, up to {args.size} posts)\n")

    posts = fetch_submissions(args.subreddit, days=args.days, size=args.size)

    if not posts:
        print("No posts returned. Check the subreddit name.")
        return

    print("\n📊  Analyzing pain points…")
    result = analyze(posts)

    print(f"\n  Total posts analyzed : {result['total_posts_analyzed']}")
    print(f"  Posts matched        : {result['total_matched']}")
    print("\n  Categories found:")
    for cat, info in result["categories"].items():
        print(f"    • {cat}: {info['count']} posts")

    if args.push:
        print("\n📤  Pushing to backend…")
        push_to_backend(args.subreddit, args.days, result)
    else:
        filename = save_to_file(args.subreddit, result)
        print(f"\n💾  Saved to {filename}")
        print("    (Run with --push to send to your backend instead.)\n")


if __name__ == "__main__":
    main()
