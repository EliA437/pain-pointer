from workers import Response, WorkerEntrypoint


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        # Handle CORS preflight
        if request.method == "OPTIONS":
            return Response(
                None,
                headers={
                    "Access-Control-Allow-Origin": "*",
                    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                    "Access-Control-Allow-Headers": "Content-Type",
                },
            )

        # Logic for POST – write to minimal `users` table
        if request.method == "POST":
            try:
                data = await request.json()
                email = data.get("email") or "test@example.com"

                stmt = self.env.DB.prepare(
                    "INSERT OR IGNORE INTO users (email) VALUES (?);"
                ).bind(email)
                await stmt.run()

                return Response.json(
                    {"message": "User saved!", "email": email},
                    headers={"Access-Control-Allow-Origin": "*"},
                )
            except Exception as e:
                return Response.json(
                    {"error": str(e)},
                    status=500,
                    headers={"Access-Control-Allow-Origin": "*"},
                )

        return Response(
            "Use POST to test",
            headers={"Access-Control-Allow-Origin": "*"},
        )