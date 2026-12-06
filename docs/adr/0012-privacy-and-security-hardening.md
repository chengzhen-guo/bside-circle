# ADR-0012: Privacy rights (export / deletion) and security hardening

- Status: Accepted (MVP); legal review of PIPEDA applicability and retention periods pending
- Date: 2026-12-06

## Context

CLAUDE.md §2.7 and §9 require privacy minimization, access/correction/deletion flows,
rate limiting and a security baseline (CSP, HSTS, server-side checks). The `data_requests`
table and per-user write limits (`src/safety/abuse.ts`) already existed.

## Decision

### Right of access — `GET /api/account/export`

- `exportMyData(db, viewer)` in `src/domain/privacy.ts` returns a JSON document with the
  requester's account (email, locale, role, status, createdAt), profile, non-deleted posts and
  comments, bookmarks, follows (other users' **handles only**), reports they filed (target type,
  reason, status — not the free-text details, case links or anything about the target),
  creator imports, notifications and data requests.
- Every query uses an explicit column allow-list. Password hashes, session token hashes,
  embeddings, other users' emails and moderation internals are never selected, so schema
  additions cannot leak into the export by accident.
- Each export writes a `data_requests` row (`export`, `completed`) and is limited by
  `assertWithinLimits(userId, "data_request")` (5 per 24 h, shared with deletion).
- The response is `Content-Disposition: attachment` and `Cache-Control: no-store, private`.

### Right to deletion — `/account/privacy`

- The user must type their handle; the action (`app/account/privacy/actions.ts`) calls
  `deleteMyAccount`, which runs in one transaction:
  - `users.status = deleted`, email → `deleted+<id>@deleted.invalid`, password hash → a value that
    is not a valid `scrypt$…` string (login can never succeed; `login()`/`resolveSession()` also
    reject `deleted`).
  - Profile: display name `已注销用户/Deleted user`, bio/city/interests cleared. The handle is kept
    so it is not immediately re-registrable for impersonation; it is not personal data beyond a
    pseudonym. (Revisit: release or randomise handles after a grace period.)
  - All posts → `deleted` with `embedding = null` (gone from feed, search and Circle AI); all
    comments → `deleted`.
  - Sessions, bookmarks, follows (both directions), reactions and notifications are deleted.
  - A `data_requests` row (`delete`, `completed`) and an `account.delete` audit log are written.
- **Retained**: reports, moderation cases/actions, appeals and audit logs (safety and legal
  obligations). They reference the opaque user id only. Creator import records are retained for
  provenance/consent evidence; their posts are deleted. This is stated on the page.

### Rate limits

`createPost` → `post` (10 / 10 min), `createReport` → `report` (20 / h). In-memory, single
process; Redis when we scale out (ADR-0001).

### Security headers (`next.config.ts`)

- Static `Content-Security-Policy`: `default-src 'self'`, `object-src 'none'`,
  `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, images `self data: blob:`.
  `script-src`/`style-src` allow `'unsafe-inline'` because Next.js emits inline bootstrap
  scripts; `'unsafe-eval'` and `ws:` are dev-only.
- `Strict-Transport-Security: max-age=63072000; includeSubDomains` in production only.
- Existing: `nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`.

## Consequences / follow-ups

- TODO: nonce-based CSP via `proxy.ts` (forces dynamic rendering of every page, which we already
  do — ADR-0001), then drop `'unsafe-inline'` from `script-src`.
- Correction is covered by profile editing; post editing is handled by the posts feature.
- Deletion is immediate. A cooling-off period, email confirmation and a re-authentication step
  (password prompt) should be considered before launch.
- Legal review must confirm retention periods for moderation/audit data and creator-import
  consent evidence.
