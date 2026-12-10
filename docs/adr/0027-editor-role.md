---
status: accepted
date: 2026-12-01
---

# Add an Editor role for content and support

Add `editor` as a third fixed staff role alongside `admin` and `super_admin`. The client's data-entry staff need to publish trivia content and answer support messages. Prices, tokens, player accounts and staff accounts require broader access.

| Dashboard area | Editor | Admin and Super Admin |
| --- | --- | --- |
| Content | Full access to sections, categories and covers, packs and questions, composed formats, ZIP import and its templates and brief, and media uploads. Pack operations include publishing, unpublishing, archiving, restoring and deleting unused packs where available. | Full access |
| Messages | Read, reply by email, record an external reply, close and reopen. | Full access |
| Public site | All announcement and promo poster operations. Save, publish and unpublish About and FAQ. | Full access, including Terms, Privacy, site settings and the logo |
| Home | Unfinished drafts, disliked questions, unanswered messages and top categories. | All figures and queues |
| Shop, Players and Audit log | No access | Full access |
| Staff | No access | Super Admin only |

Editors cannot view Terms or Privacy drafts, change site settings or upload or remove the logo. Their Home response omits sales, orders, payments, tokens, player-account figures, deletion requests and flagged accounts. Existing audited operations retain their audit records.

Super Admins can create Editors and change roles to or from Editor. The protections for their own role and the last active Super Admin still apply. This decision supersedes the two-role statement in ADR 0008 and preserves Admin's authority over prices, promotions, credits and financial operations. [ADR 0008](0008-regular-admin-operational-access.md)
