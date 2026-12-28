# GMST database schema

The initial GMST application schema is deployed to the Neon `GMST` project's `production` branch, database `neondb`.

## Tables

| Table | Purpose |
|---|---|
| `app_admins` | Dashboard administrator identities and roles |
| `whatsapp_accounts` | Connected WhatsApp account metadata |
| `contacts` | WhatsApp contacts and profile metadata |
| `chats` | Private, group, broadcast and channel conversations |
| `messages` | Message records, sender metadata and delivery state |
| `media_assets` | References to stored media files |
| `group_participants` | Group membership and WhatsApp admin roles |
| `group_settings` | Per-group welcome and moderation configuration |
| `welcome_events` | New-member welcome delivery records |
| `moderation_rules` | Configurable moderation policies |
| `moderation_violations` | Moderation audit and appeal records |
| `announcements` | Announcement content and scheduling state |
| `announcement_targets` | Per-chat announcement delivery tracking |
| `scheduled_jobs` | Persistent schedule and job metadata |
| `ai_conversations` | AI conversation context |
| `ai_messages` | AI conversation messages |
| `ai_tool_logs` | Tool authorization and execution audit |
| `student_profiles` | GMST student records |
| `quizzes` | Quiz lifecycle and native WhatsApp poll references |
| `quiz_questions` | Quiz questions and scoring |
| `quiz_options` | Answer options and correct-answer metadata |
| `quiz_votes` | Student poll votes |
| `student_scores` | Quiz results and scores |
| `channel_updates` | Channel publication records |
| `audit_logs` | System and administrator activity audit |
| `system_settings` | Application-wide configuration |

## Notes

- The schema was verified on the Neon production branch with a read-only catalog query.
- Neon Auth's existing `neon_auth` schema was left untouched.
- WhatsApp session credentials must be stored encrypted or in a secure secret store; do not put session contents in ordinary database rows or Git.
- `media_assets.storage_key` stores object-storage references, not file bytes.
- WhatsApp group administrator status must be synchronized from current participant metadata; never trust user-supplied message text for authorization.
- Redis remains a separate queue/cache service. PostgreSQL is the durable source of truth.
