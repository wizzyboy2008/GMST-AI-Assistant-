# GMST AI Assistant — Project Blueprint
**Version:** 1.0  
**Date:** 28 December 2026  
**Repository:** https://github.com/wizzyboy2008/GMST-AI-Assistant-  
**Production service:** https://gmst-ai-assistant.onrender.com

## 1. Purpose
GMST AI Assistant is a WhatsApp-based educational and community-management assistant. It automates group administration, student engagement, quizzes, announcements and support routing, while giving authorised administrators a web dashboard to monitor and manage the system.

## 2. Product requirements
### WhatsApp connection and identity
- Support QR-code linking and phone-number pairing-code linking.
- Show connection state and allow authorised reconnect/logout actions.
- Persist Baileys authentication state in Neon, encrypted with AES-256-GCM.
- Preserve credentials during temporary disconnects and restarts; purge account-scoped credentials only after confirmed logout.
- Distinguish messages sent by the connected account (fromMe) from received messages.
- Resolve WhatsApp group administrator and owner roles from current group metadata; never trust user text for permissions.

### Messaging and AI
- Use xKiro Command A through its OpenAI-compatible API.
- In groups, invoke AI only with the configured greater-than-and-space prefix (> ).
- In private DMs, respond contextually and direct users to the official GMST support number +234 707 567 3726.
- Provide conversation context, cancellation of active AI work, read receipts and typing/composing simulation.
- Keep message processing responsive: read receipt, persistence and AI generation should not unnecessarily block one another.
- Apply backend authorization to every AI-triggered administrative tool.

### Group management and moderation
- Welcome new members with real WhatsApp mentions and configurable templates.
- Support goodbye messages for members who leave or are removed.
- Delete prohibited links and remove the sender when the bot has sufficient group-admin permission; exempt current group admins.
- Keep moderation actions auditable and configurable per group.

### Education and quizzes
- Create topic-based quizzes from natural-language group commands.
- Publish one native WhatsApp poll at a time.
- Keep each question open for five minutes, then reveal the correct answer and explanation before publishing the next question.
- Store quiz questions, options, votes, results and scores in Neon.
- Publish a leaderboard after the final question and support recovery of active quizzes after reconnect.
- Note: WhatsApp native polls cannot currently be programmatically closed by this implementation. The backend stops counting votes after the configured five-minute window, but the poll may remain visually votable in WhatsApp.

### Announcements and scheduled automation
- Schedule group links, channel promotion, class information and other approved announcements.
- Track targets and delivery outcomes.
- Support paid-class information and post-class engagement/quizzes.
- Persist schedules and execution state so work can recover after a restart.

## 3. Dashboard scope
The full dashboard should provide the following navigation and capabilities:
1. **Overview** — WhatsApp connection health, active groups, recent activity, message volume, quiz activity, scheduled jobs and system alerts.
2. **WhatsApp Chats** — conversation list, message history, search and authorised reply/management actions.
3. **Contacts** — contact directory, profile metadata and search.
4. **Groups** — group list, participants, admin roles, group-specific settings and status.
5. **Channels** — channel directory, publication history and channel promotion controls where supported by the connected WhatsApp account.
6. **AI Assistant** — model/provider status, prompt and behaviour settings, group prefix and DM support-routing settings.
7. **AI Conversations** — conversation history and context management.
8. **Command History** — authorised AI tool requests, outcomes and audit trail.
9. **Welcome System** — enable/disable, welcome and goodbye templates, mention behaviour and per-group configuration.
10. **Moderation** — anti-link policy, exemptions, violations and action history.
11. **Announcements** — compose, target groups/channels, preview and delivery reporting.
12. **Scheduled Tasks** — schedule list, next run, pause/resume and execution history.
13. **Paid Classes** — class details, notices, schedules and participant/student references.
14. **Quizzes & Polls** — create/manage quizzes, active poll progress, question explanations and leaderboard.
15. **Students** — student profiles and participation records.
16. **Results & Analytics** — quiz performance, participation, group activity and exportable reports.
17. **WhatsApp Connection** — QR/pairing-code workflow, connection status, reconnect and confirmed logout.
18. **Administration** — administrator accounts, roles and permission management.
19. **Media Manager** — media references and storage metadata; do not expose private credentials.
20. **Activity Logs** — system events, admin actions, moderation and delivery events.
21. **Settings** — application-wide configuration, integrations and operational preferences.

## 4. Architecture
### Current deployed foundation (verified in repository)
- Node.js 20+ and JavaScript ES modules.
- Fastify HTTP/control server.
- Baileys WhatsApp Web client (unofficial protocol library).
- Neon PostgreSQL accessed through pg.
- xKiro OpenAI-compatible API using Cohere Command A.
- Redis client dependency reserved for queue/cache features; Redis is not currently required by the core runtime.
- Render web service hosting; Neon is the durable store for WhatsApp auth and application data.

### Original target architecture
- Frontend: React, Vite, Tailwind CSS and shadcn/ui.
- Backend: Node.js with Fastify and modular REST APIs.
- Realtime updates: Socket.IO or an equivalent authenticated realtime channel.
- Database: Neon PostgreSQL; Prisma was proposed in the original design, while the current implementation uses pg.
- Queue/cache: Redis with BullMQ for durable background scheduling where adopted.
- Runtime/deployment: Render; Docker/Nginx may be introduced if the deployment topology requires them.

The target stack is a direction, not a claim that those packages are already installed. Dashboard implementation should integrate with the existing backend and migrate deliberately rather than breaking the working WhatsApp runtime.

## 5. Suggested backend modules
- AI Core: xKiro client, conversation context, tool schemas and authorization.
- WhatsApp Engine: connection lifecycle, auth storage, messaging, polls and events.
- Moderation: policy evaluation, violations and enforcement.
- Education: students, quizzes, votes, scores and reporting.
- Automation: scheduled jobs, announcements and delivery tracking.
- Dashboard API: authenticated admin endpoints and realtime event delivery.
- Media: metadata and object-storage integration.
- Analytics: aggregated activity and educational performance metrics.

## 6. Security and operational rules
- Never commit or display API keys, database URLs, encryption keys, pairing passwords, QR payloads, pairing codes or WhatsApp auth material.
- Dashboard APIs must require authenticated admin sessions and role-based authorization.
- Enforce permissions on the server for every sensitive action.
- Keep audit records for administrator actions and automated moderation.
- Validate and rate-limit authentication and control endpoints.
- Do not expose the control API publicly without the dashboard authentication layer.
- Back up application configuration and database data without exporting secrets in plaintext.
- Treat Baileys as an unofficial WhatsApp Web integration and account for protocol changes and platform restrictions.

## 7. Current implementation status (28 December 2026)
### Implemented in the current repository/runtime
- WhatsApp QR and pairing-code connection portal.
- Encrypted Neon-backed WhatsApp auth persistence and confirmed-logout cleanup.
- Reconnect handling, group message persistence and participant/admin-role synchronization.
- Group AI prefix handling and contextual DM support redirection.
- Group welcome and anti-link moderation foundations.
- Native WhatsApp poll quiz flow with sequential five-minute questions, answer explanations, scoring and leaderboard logic.
- Stop/cancel/abort handling for active AI or quiz generation.

### Not yet completed
- Full authenticated admin dashboard and its frontend.
- Dashboard APIs for all 21 navigation areas.
- Full realtime dashboard updates.
- Complete student, paid-class, announcement scheduling, media and analytics workflows.
- Full admin identity/role management and comprehensive audit UI.
- End-to-end dashboard testing and production hardening.

## 8. Recommended dashboard delivery phases
**Phase A — Foundation:** authenticated admin session, role checks, responsive shell/navigation, overview cards, WhatsApp connection/status and database health.  
**Phase B — Core operations:** chats, contacts, groups, participants, welcome settings and moderation.  
**Phase C — Education:** students, quizzes, live quiz state, results and leaderboard analytics.  
**Phase D — Communications:** announcements, scheduled tasks, paid classes, channels and delivery reports.  
**Phase E — Governance and polish:** admin roles, AI settings, command history, media manager, audit logs, accessibility, mobile responsiveness and security testing.

## 9. Acceptance criteria
- Dashboard access is denied to unauthenticated users.
- Every administrative action is authorised on the server and logged.
- Dashboard status matches the actual WhatsApp connection and database state.
- Dashboard actions do not interrupt the working WhatsApp bot or destroy its auth session.
- Core lists, settings and reports use live Neon data rather than placeholder data.
- Errors, loading states and empty states are clear on desktop and mobile.
- A production deploy is verified before a feature is marked complete.

---
**Backup note:** This document records both the original target design and the verified state of the repository on the date above. It is a project specification, not a claim that every planned feature is already implemented.
