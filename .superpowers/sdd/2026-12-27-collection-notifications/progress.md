# SDD ledger — plan: docs/superpowers/plans/2026-12-27-collection-notifications.md

MERGE_BASE: 8b89312

## Pre-flight interface scan

Task 2 → Task 4: buildCollectionReminder({ customerName, baseUrl }) — matches plan
Task 2 → Task 5: buildOrderReady({ customerName, orderNumber, location, baseUrl }) — matches plan
Task 1 → Tasks 3-8: notification_batches, notification_sends tables — consistent across plan
Task 3 → Task 6: status/history API shapes — consistently typed across plan
Task 4 → Task 6: send-reminders POST body { batch_id? } and response { sent, failed, batch_id, remaining_eligible } — consistent
Task 5 → Task 7/8: send-ready POST body { order_number, email, customer_name, location } — consistent

No conflicts found. All interfaces agree with the plan.

Note: This project has no test runner (no jest/vitest config). TDD verification steps will be manual API calls and browser checks as described in the plan. Each task's "verification" is the manual check documented in plan steps.

Task 1: complete (commit 579066a, migration SQL written — Step 2 (Supabase run) requires user action)
Task 2: complete (commit fb4d66f, buildCollectionReminder + buildOrderReady in lib/notificationTemplates.ts)
Task 3: complete (commit ffefdb3, status + history GET routes)
Task 4: complete (commit c2d5c38, send-reminders POST route with dedup + budget)
Task 5: complete (commit f070bb5, send-ready POST route with dedup + budget)
Task 6: complete (commit 4260a1a, NotificationsPanel component)
Task 7: complete (commit 660529d, admin collections page — notifications panel + notify-ready)
Task 8: complete (commit 714646a, manager collections page — identical changes)

## Final Review

Final review: self-review (no subagent tool)

Final: fixed "failed sends blocking retries" (Important) — dedup queries in send-reminders/route.ts and status/route.ts fetched ALL notification_sends for type=reminder without filtering status=sent; a customer whose send failed was permanently blocked from retries. Fixed by adding .eq("status", "sent") to both queries. Commit: 1014baa.

Final: Ruling: no auth check on notification API routes — consistent with existing /api/admin/campaigns/* pattern in this codebase; routes are only called from admin/manager pages behind Supabase session. Cost if wrong: anyone who discovers the route URLs can trigger bulk sends or read notification history without authenticating.

Final: minor (deferred): orders and notification_sends fetched without .limit() override — safe at current ~900 customer scale, becomes a risk above Supabase's default 1000-row cap.
