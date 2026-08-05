---
name: AgriSmart platform decisions
description: Authentication, database, and AI provider choices for the crop advisory app.
---

AgriSmart uses Clerk for browser authentication, managed PostgreSQL/Drizzle for profile and advisory persistence, and a server-only Gemini API key for structured crop recommendations.

**Why:** The requested Supabase connector was cataloged but not provisioned in this workspace, and managed Gemini setup required an account upgrade; these alternatives preserve secure auth, durable data, and server-side AI without exposing credentials.

**How to apply:** Keep ownership checks on authenticated user IDs, validate AI output before saving, and never move the Gemini key into frontend code.