# NoName Web Preview 4.0.0

Build with Node 22 and ImageMagick in a clean checkout. Use the verification workflow commands. Keep the ZIP private. The handler is index.handler. Do not start the loopback server in the function.

Deploy only to a separate private Cloud Function with PREVIEW_OWNER_ID and PREVIEW_PUBLISHABLE_KEY from the test project. The file ops/preview-only/web-session.sql records the already applied Preview migration 20261228132823. Never deploy this file to Production. Do not run twice. No service key required.

Use a separate gateway with the template in gateway.yaml and an invoker scoped only to this function. Do not expose the function directly. Bind HTTPS preview.noname-stats.ru only. Disable response caching and request body, cookie and authorization logging. Confirm Host and X-Forwarded-Proto forwarding before directing traffic. Verify private assets return 401 without a session. Verify logout from another instance. Check mobile connectivity separately. Do not turn on automatic deployment until those checks and the budget check pass.

Only the nine published-statistics tables are proxied under anonymous RLS. A session is required for every file and data request. No application session or service credentials are embedded in assets. Session lifetime is 15 minutes. No offline shell or push. The in-memory login limiter is per instance only. Enforce an aggregate limit before opening the gateway. The previous loopback login remains for local tests.
