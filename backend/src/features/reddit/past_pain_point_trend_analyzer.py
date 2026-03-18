"""
Feature: Past Pain Point Trend Analyzer (Reddit)

Mirrors: frontend/src/features/reddit/PastPainPointTrendAnalyzer.tsx

Aggregates Reddit posts from the past 30 days and surfaces the dominant
pain-point trends for the user's niche.
"""
import json
import sqlite3

DB_PATH = "/Users/eliallen/Computer_Science/Projects/2026/PainPointer/backend/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/f0372acc5304dec7f4823f95c52479f63ff71c070c46b34c21f885bf11b4db4e.sqlite"


def main():
    conn = None
    cursor = None
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        cursor = conn.cursor()

        cursor.execute(
            """
            SELECT post_id, subreddit, score, title, selftext, top_comments
            FROM reddit_posts
            ORDER BY score DESC
            """
        )

        rows = cursor.fetchall()
        if not rows:
            print("No posts found in the database.")
            return

        for row in rows:
            print("=" * 60)
            print(f"Subreddit : r/{row['subreddit']}")
            print(f"Score     : {row['score']}")
            print(f"Title     : {row['title']}")
            print()
            description = (row["selftext"] or "").strip()
            print(f"Description:\n{description if description else '(no body text)'}")
            print()

            try:
                comments = json.loads(row["top_comments"] or "[]")
            except Exception:
                comments = []

            if comments:
                print("Top Comments:")
                for i, c in enumerate(comments, 1):
                    print(f"  {i}. [{c.get('score', 0)} pts] u/{c.get('author', '?')}")
                    print(f"     {c.get('body', '').strip()}")
            else:
                print("Top Comments: (none stored)")
            print()

    except sqlite3.Error as e:
        print(f"Database error: {e}")
    finally:
        if cursor:
            cursor.close()
        if conn:
            conn.close()


async def handle(request, env):
    """
    GET /features/reddit/view-last-months-trends

    Returns all posts from the last 30 days with their title, description
    (selftext), and top 3 comments, ordered by score descending.
    """
    result = await env.DB.prepare(
        """
        SELECT post_id, subreddit, score, title, selftext, top_comments
        FROM reddit_posts
        WHERE created_utc >= strftime('%s', 'now', '-30 days')
        ORDER BY score DESC
        """
    ).all()

    posts = []
    for row in (result.results if hasattr(result, "results") else []):
        raw = row.to_py() if hasattr(row, "to_py") else dict(row)

        try:
            top_comments = json.loads(raw.get("top_comments") or "[]")
        except Exception:
            top_comments = []

        posts.append({
            "post_id":      raw.get("post_id", ""),
            "subreddit":    raw.get("subreddit", ""),
            "score":        raw.get("score", 0),
            "title":        raw.get("title", ""),
            "description":  raw.get("selftext", ""),
            "top_comments": top_comments,
        })

    return {"data": posts, "message": "OK"}


if __name__ == "__main__":
    main()
