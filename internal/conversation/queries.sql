-- name: unsnooze-all
UPDATE conversations
SET snoozed_until = NULL, status_id = (SELECT id FROM conversation_statuses WHERE name = 'Open')
WHERE snoozed_until <= NOW()
  AND status_id = (SELECT id FROM conversation_statuses WHERE name = 'Snoozed');

-- name: insert-conversation
-- $11 = rate limit window start (timestamptz), $12 = max conversations (0 = unlimited)
-- $13 = subject reference marker template (placeholder: {ref})
WITH
status_id AS (
    SELECT id FROM conversation_statuses WHERE name = $2
),
reference_number AS (
    SELECT generate_reference_number($7) AS reference_number
)
INSERT INTO conversations
(contact_id, status_id, inbox_id, last_message, last_message_at, subject, reference_number, meta, custom_attributes)
SELECT
   $1,
   (SELECT id FROM status_id),
   $3,
   $4,
   $5,
   CASE
      WHEN $8 = TRUE THEN CONCAT($6::text, ' - ', REPLACE($13::text, '{ref}', (SELECT reference_number FROM reference_number)))
      ELSE $6::text
   END,
   (SELECT reference_number FROM reference_number),
   $9,
   $10
WHERE $12::int = 0 OR (SELECT COUNT(*) FROM conversations WHERE contact_id = $1 AND created_at >= $11) < $12::int
RETURNING id, uuid;

-- name: get-conversations
-- $1 = viewing user ID for per-agent unread count
-- $2 = include mentioned message UUID (true for mentioned inbox, false otherwise)
WITH matching AS MATERIALIZED (
    %[2]s
), page AS MATERIALIZED (
    %[1]s
)
SELECT
    (SELECT COUNT(*) FROM matching) as total,
    conversations.id,
    conversations.created_at,
    conversations.updated_at,
    conversations.uuid,
    conversations.reference_number,
    conversations.waiting_since,
    users.id as "contact.id",
    users.enabled as "contact.enabled",
    users.created_at as "contact.created_at",
    users.updated_at as "contact.updated_at",
    users.first_name as "contact.first_name",
    users.last_name as "contact.last_name",
    users.email as "contact.email",
    users.avatar_url as "contact.avatar_url",
    inboxes.channel as inbox_channel,
    inboxes.name as inbox_name,
    conversations.sla_policy_id,
    conversations.first_reply_at,
    conversations.last_reply_at,
    conversations.resolved_at,
    conversations.last_resolved_at,
    conversations.subject,
    conversations.last_message,
    conversations.last_message_at,
    conversations.last_message_sender,
    -- What the list shows of its last message besides the text, found as get-last-messages does.
    COALESCE((
        SELECT json_build_object(
            'uuid', m.uuid,
            'type', m.type,
            'private', m.private,
            'status', m.status,
            'provider_status', COALESCE(m.meta->>'provider_status', ''),
            'content_type', COALESCE(f.content_type, ''),
            'file_name', COALESCE(f.filename, ''),
            'files', COALESCE(f.files, 0)
        )
        FROM (
            SELECT id, uuid, type, private, status, meta
            FROM conversation_messages
            WHERE conversation_id = conversations.id
              AND created_at <= conversations.last_message_at
              AND NOT COALESCE((meta->>'continuity_email')::boolean, false)
            ORDER BY created_at DESC, sender_type = conversations.last_message_sender DESC, id
            LIMIT 1
        ) m
        LEFT JOIN LATERAL (
            SELECT content_type, filename, COUNT(*) OVER () AS files
            FROM media
            WHERE model_type = 'messages' AND model_id = m.id AND disposition IS DISTINCT FROM 'inline'
            ORDER BY id
            LIMIT 1
        ) f ON true
    ), 'null'::json) AS last_message_info,
    conversations.contact_last_seen_at,
    conversations.last_interaction,
    conversations.last_interaction_at,
    conversations.last_interaction_sender,
    conversations.next_sla_deadline_at,
    conversations.priority_id,
    conversations.assigned_user_id,
    conversations.assigned_team_id,
    CASE WHEN assignee.id IS NULL THEN 'null'::json ELSE json_build_object(
        'id', assignee.id,
        'first_name', assignee.first_name,
        'last_name', assignee.last_name,
        'avatar_url', assignee.avatar_url,
        'type', assignee.type,
        'availability_status', assignee.availability_status
    ) END AS assignee,
    -- Only what the contact wrote is unread, up to 100. An epoch is a mark-conversation-unread without a message to point to.
    GREATEST((
    SELECT COUNT(*)
    FROM (
        SELECT 1 FROM conversation_messages
        WHERE conversation_id = conversations.id
        AND type = 'incoming'
        AND created_at > COALESCE(
            (SELECT last_seen_at FROM conversation_last_seen
             WHERE conversation_id = conversations.id AND user_id = $1),
            'epoch'
        )
        LIMIT 100
    ) t
    ), (
    SELECT COUNT(*) FROM conversation_last_seen
    WHERE conversation_id = conversations.id AND user_id = $1 AND last_seen_at = 'epoch'
    )) as unread_message_count,
    COALESCE((
        SELECT json_agg(t.name ORDER BY t.name)
        FROM conversation_tags ct
        JOIN tags t ON t.id = ct.tag_id
        WHERE ct.conversation_id = conversations.id
    ), '[]'::json) AS tags,
    conversation_statuses.name as status,
    conversation_priorities.name as priority,
    as_latest.first_response_deadline_at,
    as_latest.resolution_deadline_at,
    as_latest.id as applied_sla_id,
    nxt_resp_event.deadline_at AS next_response_deadline_at,
    nxt_resp_event.met_at as next_response_met_at,
    CASE WHEN $2 = true THEN (
        SELECT msg.uuid
        FROM conversation_mentions cm2
        JOIN conversation_messages msg ON msg.id = cm2.message_id
        WHERE cm2.conversation_id = conversations.id
          AND (cm2.mentioned_user_id = $1 OR EXISTS(
              SELECT 1 FROM team_members tm2
              WHERE tm2.team_id = cm2.mentioned_team_id AND tm2.user_id = $1
          ))
        ORDER BY cm2.created_at DESC
        LIMIT 1
    ) ELSE NULL END as mentioned_message_uuid,
    page.pinned
    FROM page
    JOIN conversations ON conversations.id = page.id
    JOIN users ON contact_id = users.id
    LEFT JOIN users assignee ON conversations.assigned_user_id = assignee.id
        AND assignee.deleted_at IS NULL AND (assignee.email != 'System' OR assignee.type = 'ai_assistant')
    JOIN inboxes ON inbox_id = inboxes.id  
    LEFT JOIN conversation_statuses ON status_id = conversation_statuses.id
    LEFT JOIN conversation_priorities ON priority_id = conversation_priorities.id
    LEFT JOIN LATERAL (
        SELECT id, first_response_deadline_at, resolution_deadline_at
        FROM applied_slas 
        WHERE conversation_id = conversations.id 
        ORDER BY created_at DESC LIMIT 1
    ) as_latest ON true
    LEFT JOIN LATERAL (
        SELECT se.deadline_at, se.met_at
        FROM sla_events se
        WHERE se.applied_sla_id = as_latest.id
        AND se.type = 'next_response'
        ORDER BY se.created_at DESC
        LIMIT 1
    ) nxt_resp_event ON true
-- The viewing agent's pinned conversations come first, as WhatsApp keeps pinned chats on top.
ORDER BY page.pinned DESC, page.sort_value %[3]s NULLS LAST

-- name: get-conversations-page-base
-- $1 = viewing user ID, whose pins go first.
SELECT conversations.id, %s AS sort_value,
    EXISTS (SELECT 1 FROM conversation_pins cp WHERE cp.conversation_id = conversations.id AND cp.user_id = $1) AS pinned
FROM conversations
-- Foreign keys guarantee these rows exist. LEFT JOIN lets unused filter joins be removed.
LEFT JOIN users ON conversations.contact_id = users.id
LEFT JOIN inboxes ON conversations.inbox_id = inboxes.id
LEFT JOIN conversation_statuses ON conversations.status_id = conversation_statuses.id
WHERE 1=1 %s

-- name: get-conversation-list-item
SELECT
    conversations.id,
    conversations.created_at,
    conversations.updated_at,
    conversations.uuid,
    conversations.reference_number,
    conversations.waiting_since,
    users.id as "contact.id",
    users.enabled as "contact.enabled",
    users.created_at as "contact.created_at",
    users.updated_at as "contact.updated_at",
    users.first_name as "contact.first_name",
    users.last_name as "contact.last_name",
    users.email as "contact.email",
    users.avatar_url as "contact.avatar_url",
    inboxes.channel as inbox_channel,
    inboxes.name as inbox_name,
    conversations.sla_policy_id,
    conversations.first_reply_at,
    conversations.last_reply_at,
    conversations.resolved_at,
    conversations.subject,
    conversations.last_message,
    conversations.last_message_at,
    conversations.last_message_sender,
    -- What the list shows of its last message besides the text, found as get-last-messages does.
    COALESCE((
        SELECT json_build_object(
            'uuid', m.uuid,
            'type', m.type,
            'private', m.private,
            'status', m.status,
            'provider_status', COALESCE(m.meta->>'provider_status', ''),
            'content_type', COALESCE(f.content_type, ''),
            'file_name', COALESCE(f.filename, ''),
            'files', COALESCE(f.files, 0)
        )
        FROM (
            SELECT id, uuid, type, private, status, meta
            FROM conversation_messages
            WHERE conversation_id = conversations.id
              AND created_at <= conversations.last_message_at
              AND NOT COALESCE((meta->>'continuity_email')::boolean, false)
            ORDER BY created_at DESC, sender_type = conversations.last_message_sender DESC, id
            LIMIT 1
        ) m
        LEFT JOIN LATERAL (
            SELECT content_type, filename, COUNT(*) OVER () AS files
            FROM media
            WHERE model_type = 'messages' AND model_id = m.id AND disposition IS DISTINCT FROM 'inline'
            ORDER BY id
            LIMIT 1
        ) f ON true
    ), 'null'::json) AS last_message_info,
    conversations.contact_last_seen_at,
    conversations.last_interaction,
    conversations.last_interaction_at,
    conversations.last_interaction_sender,
    conversations.next_sla_deadline_at,
    conversations.priority_id,
    conversations.assigned_user_id,
    conversations.assigned_team_id,
    CASE WHEN assignee.id IS NULL THEN 'null'::json ELSE json_build_object(
        'id', assignee.id,
        'first_name', assignee.first_name,
        'last_name', assignee.last_name,
        'avatar_url', assignee.avatar_url,
        'type', assignee.type,
        'availability_status', assignee.availability_status
    ) END AS assignee,
    COALESCE((
        SELECT json_agg(t.name ORDER BY t.name)
        FROM conversation_tags ct
        JOIN tags t ON t.id = ct.tag_id
        WHERE ct.conversation_id = conversations.id
    ), '[]'::json) AS tags,
    conversation_statuses.name as status,
    conversation_priorities.name as priority,
    as_latest.first_response_deadline_at,
    as_latest.resolution_deadline_at,
    as_latest.id as applied_sla_id,
    nxt_resp_event.deadline_at AS next_response_deadline_at,
    nxt_resp_event.met_at as next_response_met_at
FROM conversations
JOIN users ON contact_id = users.id
LEFT JOIN users assignee ON conversations.assigned_user_id = assignee.id
    AND assignee.deleted_at IS NULL AND (assignee.email != 'System' OR assignee.type = 'ai_assistant')
JOIN inboxes ON inbox_id = inboxes.id
LEFT JOIN conversation_statuses ON status_id = conversation_statuses.id
LEFT JOIN conversation_priorities ON priority_id = conversation_priorities.id
LEFT JOIN LATERAL (
    SELECT id, first_response_deadline_at, resolution_deadline_at
    FROM applied_slas
    WHERE conversation_id = conversations.id
    ORDER BY created_at DESC LIMIT 1
) as_latest ON true
LEFT JOIN LATERAL (
    SELECT se.deadline_at, se.met_at
    FROM sla_events se
    WHERE se.applied_sla_id = as_latest.id
    AND se.type = 'next_response'
    ORDER BY se.created_at DESC
    LIMIT 1
) nxt_resp_event ON true
WHERE conversations.uuid = $1::uuid;

-- name: get-conversation
SELECT
   c.id,
   c.created_at,
   c.updated_at,
   c.closed_at,
   c.resolved_at,
   c.last_resolved_at,
   c.contact_last_seen_at,
   c.inbox_id,
   inb.name as inbox_name,
   COALESCE(inb.from, '') as inbox_mail,
   COALESCE(inb.config->>'reply_to', '') as inbox_reply_to,
   COALESCE((SELECT jsonb_agg(jsonb_build_object('email', email, 'verification_status', verification_status, 'verified_at', verified_at) ORDER BY position, id) FROM inbox_email_addresses WHERE inbox_id = inb.id AND kind = 'alias'), '[]'::jsonb) AS inbox_aliases,
   COALESCE(inb.channel::TEXT, '') as inbox_channel,
   c.status_id,
   c.priority_id,
   p.name as priority,
   s.name as status,
   s.category as status_category,
   c.uuid,
   c.reference_number,
   c.first_reply_at,
   c.last_reply_at,
   c.waiting_since,
   c.snoozed_until,
   c.assigned_user_id,
   c.assigned_team_id,
   CASE WHEN assignee.id IS NULL THEN 'null'::json ELSE json_build_object(
       'id', assignee.id,
       'first_name', assignee.first_name,
       'last_name', assignee.last_name,
       'avatar_url', assignee.avatar_url,
       'type', assignee.type,
       'availability_status', assignee.availability_status
   ) END AS assignee,
   c.subject,
   c.contact_id,
   c.sla_policy_id,
   c.next_sla_deadline_at,
   c.meta,
   sla.name as sla_policy_name,
   c.last_message_at,
   c.last_message_sender,
   c.last_message,
   c.last_interaction,
   c.last_interaction_at,
   c.last_interaction_sender,
   c.custom_attributes,
   (SELECT COALESCE(
       (SELECT json_agg(t.name)
       FROM tags t
       INNER JOIN conversation_tags ct ON ct.tag_id = t.id
       WHERE ct.conversation_id = c.id),
       '[]'::json
   )) AS tags,
   ct.id as "contact.id",
   ct.created_at as "contact.created_at",
   ct.updated_at as "contact.updated_at",
   ct.first_name as "contact.first_name",
   ct.last_name as "contact.last_name", 
   ct.email as "contact.email",
   ct.type as "contact.type",
   ct.availability_status as "contact.availability_status",
   ct.avatar_url as "contact.avatar_url",
   ct.phone_number as "contact.phone_number",
   ct.phone_number_country_code as "contact.phone_number_country_code",
   ct.country as "contact.country",
   ct.custom_attributes as "contact.custom_attributes",
   ct.enabled as "contact.enabled",
   ct.last_active_at as "contact.last_active_at",
   ct.last_login_at as "contact.last_login_at",
   ct.external_user_id as "contact.external_user_id",
   (SELECT json_agg(json_build_object('channel', cci.channel, 'identifier', cci.identifier))
      FROM contact_channel_identities cci WHERE cci.contact_id = ct.id AND NOT (cci.channel = 'whatsapp' AND cci.identifier LIKE '%.%')) as "contact.channel_identities",
   as_latest.first_response_deadline_at,
   as_latest.resolution_deadline_at,
   as_latest.id as applied_sla_id,
   nxt_resp_event.deadline_at AS next_response_deadline_at,
   nxt_resp_event.met_at as next_response_met_at,
   c.last_continuity_email_sent_at,
   c.last_inbound_at,
   (SELECT MAX(c2.last_inbound_at) FROM conversations c2 WHERE c2.contact_id = c.contact_id AND c2.inbox_id = c.inbox_id) AS contact_last_inbound_at,
   csat.rating as csat_rating,
   csat.feedback as csat_feedback,
   csat.response_timestamp as csat_responded_at
FROM conversations c
JOIN users ct ON c.contact_id = ct.id
LEFT JOIN users assignee ON c.assigned_user_id = assignee.id
    AND assignee.deleted_at IS NULL AND (assignee.email != 'System' OR assignee.type = 'ai_assistant')
JOIN inboxes inb ON c.inbox_id = inb.id
LEFT JOIN LATERAL (
    SELECT rating, feedback, response_timestamp
    FROM csat_responses
    WHERE conversation_id = c.id
    ORDER BY response_timestamp DESC NULLS LAST, created_at DESC
    LIMIT 1
) csat ON true
LEFT JOIN sla_policies sla ON c.sla_policy_id = sla.id
LEFT JOIN teams at ON at.id = c.assigned_team_id
LEFT JOIN conversation_statuses s ON c.status_id = s.id
LEFT JOIN conversation_priorities p ON c.priority_id = p.id
LEFT JOIN LATERAL (
    SELECT id, first_response_deadline_at, resolution_deadline_at
    FROM applied_slas
    WHERE conversation_id = c.id 
    ORDER BY created_at DESC LIMIT 1
) as_latest ON true
LEFT JOIN LATERAL (
  SELECT se.deadline_at, se.met_at
  FROM sla_events se
  WHERE se.applied_sla_id = as_latest.id
  AND se.type = 'next_response'
  ORDER BY se.created_at DESC
  LIMIT 1
) nxt_resp_event ON true
WHERE
  ($1 > 0 AND c.id = $1)
  OR
  (NULLIF($2, '')::uuid IS NOT NULL AND c.uuid = NULLIF($2, '')::uuid)
  OR
  ($3::TEXT != '' AND c.reference_number = $3::TEXT)


-- name: get-conversations-created-after
SELECT
    c.id,
    c.uuid
FROM conversations c
WHERE COALESCE(c.last_message_at, c.created_at) > $1 AND c.id > $2
ORDER BY c.id
LIMIT $3;

-- name: get-contact-previous-conversations
SELECT
    c.id,
    c.created_at,
    c.updated_at,
    c.uuid,
    c.subject,
    u.first_name AS "contact.first_name",
    u.last_name AS "contact.last_name",
    u.avatar_url AS "contact.avatar_url",
    c.last_message as last_message,
    c.last_message_at as last_message_at
FROM users u
JOIN conversations c ON c.contact_id = u.id
WHERE c.contact_id = $1
  AND $5
  AND (
       $6
    OR ($7 AND c.assigned_user_id = $3)
    OR ($8 AND c.assigned_team_id = ANY($4::int[]))
    OR ($9 AND c.assigned_team_id = ANY($4::int[]) AND c.assigned_user_id IS NULL)
    OR ($10 AND c.assigned_user_id IS NULL AND c.assigned_team_id IS NULL)
  )
ORDER BY c.created_at DESC
LIMIT $2;

-- name: get-contact-conversations-for-ai
SELECT
    c.id,
    c.reference_number,
    c.subject,
    cs.name AS status,
    c.created_at,
    c.last_message_at,
    c.assigned_user_id,
    c.assigned_team_id
FROM conversations c
LEFT JOIN conversation_statuses cs ON c.status_id = cs.id
WHERE c.contact_id = $1
  AND c.id != $2
ORDER BY c.created_at DESC
LIMIT 50;

-- name: get-conversations-by-contact-email-for-ai
SELECT
    c.id,
    c.reference_number,
    c.subject,
    cs.name AS status,
    c.created_at,
    c.last_message_at,
    c.assigned_user_id,
    c.assigned_team_id,
    TRIM(CONCAT(u.first_name, ' ', COALESCE(u.last_name, ''))) AS contact_name
FROM conversations c
JOIN users u ON c.contact_id = u.id
LEFT JOIN conversation_statuses cs ON c.status_id = cs.id
WHERE LOWER(u.email) = LOWER($1)
  AND u.type = 'contact'
  AND u.deleted_at IS NULL
ORDER BY c.created_at DESC
LIMIT 50;

-- name: get-chat-conversation
SELECT
    COALESCE((SELECT json_agg(json_build_object('name', media.filename, 'content_type', media.content_type, 'uuid', media.uuid, 'size', media.size, 'content_id', media.content_id, 'disposition', media.disposition))
      FROM media WHERE media.model_type = 'messages' AND media.model_id = (
        SELECT m.id FROM conversation_messages m
        WHERE m.conversation_id = c.id AND m.private = FALSE AND m.type IN ('incoming', 'outgoing')
        ORDER BY m.created_at DESC, m.id DESC LIMIT 1
      )), '[]'::json) AS "last_message.attachments",
    COALESCE(c.contact_last_seen_at, c.created_at) AS contact_last_seen_at,
    c.created_at,
    c.uuid,
    COALESCE(c.subject, '') AS subject,
    cs.name as status,
    COALESCE(c.last_interaction, '') as "last_message.content",
    c.last_interaction_at as "last_message.created_at",
    COALESCE(lis.id, 0) AS "last_message.author.id",
    COALESCE(lis.first_name, '') AS "last_message.author.first_name",
    COALESCE(lis.last_name, '') AS "last_message.author.last_name",
    COALESCE(lis.avatar_url, '') AS "last_message.author.avatar_url",
    COALESCE(c.last_interaction_sender::TEXT, '') AS "last_message.author.type",
    (SELECT CASE WHEN COUNT(*) > 9 THEN 10 ELSE COUNT(*) END
     FROM (
         SELECT 1 FROM conversation_messages unread
         WHERE unread.conversation_id = c.id
           AND unread.created_at > COALESCE(c.contact_last_seen_at, c.created_at)
           AND unread.type = 'outgoing'
           AND unread.private = false
         LIMIT 10
     ) t) AS unread_message_count,
    COALESCE(au.availability_status::TEXT, '') as "assignee.availability_status",
    au.avatar_url as "assignee.avatar_url",
    COALESCE(au.first_name, '') as "assignee.first_name",
    COALESCE(au.id, 0) as "assignee.id",
    COALESCE(au.last_name, '') as "assignee.last_name",
    COALESCE(au.type::TEXT, '') as "assignee.type",
    COALESCE(aa.expectation, '') as "assignee.expectation"
FROM conversations c
INNER JOIN inboxes inb on c.inbox_id = inb.id
LEFT JOIN conversation_statuses cs ON c.status_id = cs.id
LEFT JOIN users au ON c.assigned_user_id = au.id
LEFT JOIN ai_assistants aa ON aa.user_id = au.id
LEFT JOIN users lis ON c.last_interaction_sender_id = lis.id
WHERE c.uuid = $1
  AND inb.deleted_at IS NULL;

-- name: get-contact-unread-preview-messages
SELECT
    m.id,
    m.created_at,
    m.status,
    m.type,
    m.content,
    m.text_content,
    m.content_type,
    m.conversation_id,
    m.uuid,
    m.private,
    m.sender_id,
    m.sender_type,
    m.meta,
    c.uuid AS conversation_uuid,
    u.id AS "author.id",
    u.first_name AS "author.first_name",
    u.last_name AS "author.last_name",
    u.email AS "author.email",
    u.avatar_url AS "author.avatar_url",
    u.availability_status AS "author.availability_status",
    u.type AS "author.type",
    u.last_active_at AS "author.last_active_at",
    COALESCE(
      (SELECT json_agg(
        json_build_object(
          'name', filename,
          'content_type', content_type,
          'uuid', uuid,
          'size', size,
          'content_id', content_id,
          'disposition', disposition
        ) ORDER BY filename
      ) FROM media
      WHERE model_type = 'messages' AND model_id = m.id),
    '[]'::json) AS attachments
FROM conversation_messages m
JOIN conversations c ON c.id = m.conversation_id
JOIN inboxes inb ON inb.id = c.inbox_id
JOIN users u ON u.id = m.sender_id
WHERE c.contact_id = $1
  AND c.inbox_id = $2
  AND inb.deleted_at IS NULL
  AND m.created_at > COALESCE(c.contact_last_seen_at, c.created_at)
  AND m.type = 'outgoing'
  AND m.private = false
  AND u.type IN ('agent', 'ai_assistant')
  AND (m.meta IS NULL OR NOT COALESCE((m.meta->>'continuity_email')::boolean, false))
ORDER BY m.created_at DESC, m.id DESC
LIMIT $3;

-- name: get-contact-chat-conversations
SELECT
    COALESCE((SELECT json_agg(json_build_object('name', media.filename, 'content_type', media.content_type, 'uuid', media.uuid, 'size', media.size, 'content_id', media.content_id, 'disposition', media.disposition))
      FROM media WHERE media.model_type = 'messages' AND media.model_id = (
        SELECT m.id FROM conversation_messages m
        WHERE m.conversation_id = c.id AND m.private = FALSE AND m.type IN ('incoming', 'outgoing')
        ORDER BY m.created_at DESC, m.id DESC LIMIT 1
      )), '[]'::json) AS "last_message.attachments",
    COALESCE(c.contact_last_seen_at, c.created_at) AS contact_last_seen_at,
    c.created_at,
    c.uuid,
    COALESCE(c.subject, '') AS subject,
    cs.name as status,
    COALESCE(c.last_interaction, '') as "last_message.content",
    c.last_interaction_at as "last_message.created_at",
    COALESCE(lis.id, 0) AS "last_message.author.id",
    COALESCE(lis.first_name, '') AS "last_message.author.first_name",
    COALESCE(lis.last_name, '') AS "last_message.author.last_name",
    COALESCE(lis.avatar_url, '') AS "last_message.author.avatar_url",
    COALESCE(c.last_interaction_sender::TEXT, '') AS "last_message.author.type",
    (SELECT CASE WHEN COUNT(*) > 9 THEN 10 ELSE COUNT(*) END
     FROM (
         SELECT 1 FROM conversation_messages unread
         WHERE unread.conversation_id = c.id
           AND unread.created_at > COALESCE(c.contact_last_seen_at, c.created_at)
           AND unread.type = 'outgoing'
           AND unread.private = false
         LIMIT 10
     ) t) AS unread_message_count,
    COALESCE(au.availability_status::TEXT, '') as "assignee.availability_status",
    au.avatar_url as "assignee.avatar_url",
    COALESCE(au.first_name, '') as "assignee.first_name",
    COALESCE(au.id, 0) as "assignee.id",
    COALESCE(au.last_name, '') as "assignee.last_name",
    COALESCE(au.type::TEXT, '') as "assignee.type"
FROM conversations c
INNER JOIN inboxes inb ON c.inbox_id = inb.id
INNER JOIN users con ON c.contact_id = con.id
LEFT JOIN conversation_statuses cs ON c.status_id = cs.id
LEFT JOIN users au ON c.assigned_user_id = au.id
LEFT JOIN users lis ON c.last_interaction_sender_id = lis.id
WHERE c.contact_id = $1 AND c.inbox_id = $2
  AND inb.deleted_at IS NULL
  AND con.deleted_at IS NULL
ORDER BY c.created_at DESC
LIMIT 200;

-- name: get-conversation-uuid
SELECT uuid from conversations where id = $1;

-- name: get-conversation-uuids-by-reference-number
SELECT reference_number, uuid::TEXT FROM conversations WHERE reference_number = ANY($1::text[]);

-- name: get-conversation-inbox-contact
SELECT inbox_id, contact_id FROM conversations WHERE uuid = $1;

-- name: update-conversation-assigned-user
UPDATE conversations
SET assigned_user_id = $2,
updated_at = NOW()
WHERE uuid = $1;

-- name: claim-unassigned-conversation
-- Assigns only if the conversation is still unassigned in the team and the user is still an enabled, non-away agent of that team.
-- Offline agents are also rejected when the team has skip_offline_agents enabled.
WITH assignee AS (
    SELECT u.id
    FROM users u
    JOIN team_members tm ON tm.user_id = u.id AND tm.team_id = $3
    JOIN teams t ON t.id = tm.team_id
    WHERE u.id = $2 AND u.deleted_at IS NULL AND u.type = 'agent' AND u.enabled = true
    AND u.availability_status NOT IN ('away_manual', 'away_and_reassigning')
    AND NOT (t.skip_offline_agents AND u.availability_status = 'offline')
),
claimed AS (
    UPDATE conversations
    SET assigned_user_id = $2,
    updated_at = NOW()
    WHERE uuid = $1 AND assigned_user_id IS NULL AND assigned_team_id = $3
    AND EXISTS (SELECT 1 FROM assignee)
    RETURNING id
)
SELECT EXISTS (SELECT 1 FROM assignee), EXISTS (SELECT 1 FROM claimed);

-- name: update-conversation-contact-last-seen
UPDATE conversations
SET contact_last_seen_at = NOW(),
updated_at = NOW()
WHERE uuid = $1
RETURNING contact_last_seen_at;

-- name: update-conversation-assigned-team
UPDATE conversations
SET assigned_team_id = $2,
updated_at = NOW()
WHERE uuid = $1;


-- name: update-conversation-status
WITH new_status AS (
    SELECT id, category FROM conversation_statuses WHERE name = $2
)
UPDATE conversations
SET status_id        = (SELECT id FROM new_status),
    resolved_at      = COALESCE(resolved_at, CASE WHEN (SELECT category FROM new_status) = 'resolved' THEN NOW() END),
    last_resolved_at = CASE WHEN (SELECT category FROM new_status) = 'resolved' THEN NOW() ELSE last_resolved_at END,
    closed_at        = COALESCE(closed_at,   CASE WHEN $2 = 'Closed'                                  THEN NOW() END),
    snoozed_until    = CASE WHEN $2 = 'Snoozed' THEN $3::timestamptz ELSE NULL END,
    updated_at       = NOW()
WHERE uuid = $1;

-- name: get-user-active-conversations-count
-- Conversations are not closed once answered, so only those waiting for an answer take an agent's time.
SELECT COUNT(*) FROM conversations WHERE status_id IN (SELECT id FROM conversation_statuses WHERE category = 'open') AND assigned_user_id = $1 AND waiting_since IS NOT NULL;

-- name: get-sidebar-standard-counts
SELECT
    COUNT(*) FILTER (WHERE conversations.assigned_user_id = $1) AS assigned,
    COUNT(*) FILTER (WHERE conversations.assigned_user_id IS NULL AND conversations.assigned_team_id IS NULL) AS unassigned,
    COUNT(*) FILTER (WHERE EXISTS (
        SELECT 1 FROM conversation_mentions cm
        WHERE cm.conversation_id = conversations.id
          AND (cm.mentioned_user_id = $1 OR EXISTS (
              SELECT 1 FROM team_members tm
              WHERE tm.team_id = cm.mentioned_team_id AND tm.user_id = $1
          ))
    )) AS mentioned,
    COUNT(*) AS "all"
FROM conversations
WHERE conversations.status_id IN (SELECT id FROM conversation_statuses WHERE category = 'open');

-- name: get-conversations-count-base
-- The list-type WHERE clause is appended at %s; view filters are added by BuildFilterQuery.
SELECT 1
FROM conversations
JOIN users ON contact_id = users.id
JOIN inboxes ON inbox_id = inboxes.id
LEFT JOIN conversation_statuses ON status_id = conversation_statuses.id
WHERE TRUE
%s

-- name: update-conversation-priority
UPDATE conversations 
SET priority_id = p.id,
    updated_at = NOW()
FROM conversation_priorities p
WHERE conversations.uuid = $1 AND p.name = $2;

-- name: upsert-user-last-seen
INSERT INTO conversation_last_seen (user_id, conversation_id, last_seen_at, updated_at)
SELECT $1, c.id, COALESCE(m.created_at, NOW()), clock_timestamp()
FROM conversations c
LEFT JOIN conversation_messages m ON m.conversation_id = c.id AND m.uuid = NULLIF($3::text, '')::uuid
WHERE c.uuid = $2 AND ($3::text = '' OR m.id IS NOT NULL)
ON CONFLICT (conversation_id, user_id)
DO UPDATE SET
    last_seen_at = GREATEST(conversation_last_seen.last_seen_at, EXCLUDED.last_seen_at),
    updated_at = GREATEST(conversation_last_seen.updated_at + INTERVAL '1 microsecond', clock_timestamp())
RETURNING last_seen_at, (EXTRACT(EPOCH FROM updated_at) * 1000000)::bigint AS read_version;

-- name: update-conversation-last-message
-- $1=id, $2=uuid, $3=content, $4=sender_type, $5=timestamp, $6=message_type, $7=private, $8=sender_id
-- An activity (assigned, tagged...) is not a message: the conversation keeps its place in the list and its preview,
-- unless nothing was written in it yet.
UPDATE conversations SET
    last_message = CASE WHEN $6 = 'activity' AND last_message_sender IS NOT NULL THEN last_message ELSE $3 END,
    last_message_sender = CASE WHEN $6 = 'activity' AND last_message_sender IS NOT NULL THEN last_message_sender ELSE $4 END,
    last_message_sender_id = CASE WHEN $6 = 'activity' AND last_message_sender IS NOT NULL THEN last_message_sender_id ELSE $8 END,
    last_message_at = CASE WHEN $6 = 'activity' AND last_message_sender IS NOT NULL THEN last_message_at ELSE $5 END,
    last_interaction = CASE WHEN $6 != 'activity' AND $7 = false THEN $3 ELSE last_interaction END,
    last_interaction_sender = CASE WHEN $6 != 'activity' AND $7 = false THEN $4 ELSE last_interaction_sender END,
    last_interaction_sender_id = CASE WHEN $6 != 'activity' AND $7 = false THEN $8 ELSE last_interaction_sender_id END,
    last_interaction_at = CASE WHEN $6 != 'activity' AND $7 = false THEN $5 ELSE last_interaction_at END,
    updated_at = NOW()
WHERE CASE
    WHEN $1 > 0 THEN id = $1
    ELSE uuid = $2
END

-- name: get-conversation-participants
SELECT users.id as id, first_name, last_name, avatar_url 
FROM conversation_participants
INNER JOIN users ON users.id = conversation_participants.user_id
WHERE conversation_id =
(
    SELECT id FROM conversations WHERE uuid = $1
);

-- name: get-enabled-agent-ids
SELECT id FROM users WHERE type = 'agent' AND enabled AND deleted_at IS NULL AND email IS DISTINCT FROM 'System';

-- name: get-conversation-participant-agents
SELECT users.id, users.first_name, users.last_name, users.email
FROM conversation_participants
INNER JOIN users ON users.id = conversation_participants.user_id
WHERE conversation_participants.conversation_id = (SELECT id FROM conversations WHERE uuid = $1)
  AND users.type = 'agent'
  AND EXISTS (
      SELECT 1 FROM conversation_messages m
      WHERE m.conversation_id = conversation_participants.conversation_id
        AND m.sender_id = users.id
        AND m.sender_type = 'agent'
        AND m.type = 'outgoing'
        AND NOT m.private
  )
  AND users.email != 'System'
  AND users.enabled
  AND users.deleted_at IS NULL;

-- name: insert-conversation-participant
INSERT INTO conversation_participants
(user_id, conversation_id)
VALUES($1, (SELECT id FROM conversations WHERE uuid = $2))
ON CONFLICT (conversation_id, user_id) DO NOTHING;

-- name: get-unassigned-conversations
SELECT
    c.created_at,
    c.updated_at,
    c.uuid,
    c.assigned_team_id,
    inb.channel as inbox_channel,
    inb.name as inbox_name
FROM conversations c
    JOIN inboxes inb ON c.inbox_id = inb.id 
WHERE c.assigned_user_id IS NULL
  AND c.assigned_team_id IN (SELECT id FROM teams WHERE conversation_assignment_type = 'Round robin')
ORDER BY c.created_at ASC;

-- name: add-conversation-tags
-- Insert new tags
INSERT INTO conversation_tags (conversation_id, tag_id)
  SELECT c.id, t.id
  FROM conversations c, tags t
  WHERE t.name = ANY($2::text[]) AND c.uuid = $1
  ON CONFLICT (conversation_id, tag_id) DO UPDATE SET tag_id = EXCLUDED.tag_id;

-- name: set-conversation-tags
WITH conversation_id AS (
    SELECT id FROM conversations WHERE uuid = $1
),
-- Insert new tags
inserted AS (
    INSERT INTO conversation_tags (conversation_id, tag_id)
    SELECT conversation_id.id, t.id
    FROM conversation_id, tags t
    WHERE t.name = ANY($2::text[])
    ON CONFLICT (conversation_id, tag_id) DO UPDATE SET tag_id = EXCLUDED.tag_id
)
-- Delete tags that are not in the new list
DELETE FROM conversation_tags
WHERE conversation_id = (SELECT id FROM conversation_id) 
AND tag_id NOT IN (
    SELECT id FROM tags WHERE name = ANY($2::text[])
);

-- name: remove-conversation-tags
-- Delete tags that are not in the new list
DELETE FROM conversation_tags
WHERE conversation_id = (SELECT id FROM conversations WHERE uuid = $1)
AND tag_id IN (
    SELECT id FROM tags WHERE name = ANY($2::text[])
);

-- name: get-conversation-tags
SELECT t.name
FROM conversation_tags ct
JOIN tags t ON ct.tag_id = t.id
WHERE ct.conversation_id = (SELECT id FROM conversations WHERE uuid = $1);

-- name: get-conversation-uuid-from-message-uuid
SELECT c.uuid AS conversation_uuid
FROM conversation_messages m
JOIN conversations c ON m.conversation_id = c.id
WHERE m.uuid = $1;

-- name: get-open-conversation-uuids-by-assignee
SELECT uuid FROM conversations
WHERE assigned_user_id = $1 AND status_id IN (SELECT id FROM conversation_statuses WHERE category != 'resolved');

-- name: unassign-open-conversation
-- Clears the user assignee only while the conversation is still assigned to that user and not resolved.
UPDATE conversations
SET assigned_user_id = NULL,
    updated_at = NOW()
WHERE uuid = $1 AND assigned_user_id = $2 AND status_id IN (SELECT id FROM conversation_statuses WHERE category != 'resolved');

-- name: update-conversation-custom-attributes
-- An attribute sent as null is removed.
UPDATE conversations
SET custom_attributes = jsonb_strip_nulls(COALESCE(custom_attributes, '{}'::jsonb) || $2::jsonb),
    updated_at = NOW()
WHERE uuid = $1
RETURNING custom_attributes;

-- name: start-conversation-waiting-since
UPDATE conversations
SET waiting_since = $2,
    updated_at = NOW()
WHERE uuid = $1 AND waiting_since IS NULL;

-- name: update-conversation-reply-timestamps
WITH old AS (
    SELECT first_reply_at IS NULL AS is_first FROM conversations WHERE id = $1
)
UPDATE conversations SET
    first_reply_at = COALESCE(conversations.first_reply_at, $2),
    last_reply_at = $2,
    waiting_since = NULL,
    updated_at = NOW()
FROM old WHERE conversations.id = $1
RETURNING old.is_first AS is_first_reply;

-- name: remove-conversation-assignee
UPDATE conversations
SET
    assigned_user_id = CASE WHEN $2 = 'user' THEN NULL ELSE assigned_user_id END,
    assigned_team_id = CASE WHEN $2 = 'team' THEN NULL ELSE assigned_team_id END,
    updated_at = NOW()
WHERE uuid = $1;

-- name: re-open-conversation
-- Open conversation if it is not already open and unset the assigned user if they are away and reassigning, disabled or deleted.
UPDATE conversations
SET 
  status_id = (SELECT id FROM conversation_statuses WHERE name = 'Open'),
  snoozed_until = NULL,
  updated_at = NOW(),
  assigned_user_id = CASE
    WHEN EXISTS (
      SELECT 1 FROM users 
      WHERE users.id = conversations.assigned_user_id 
        AND (users.availability_status = 'away_and_reassigning' OR users.enabled = false OR users.deleted_at IS NOT NULL)
    ) THEN NULL
    ELSE assigned_user_id
  END
WHERE 
  uuid = $1
  AND status_id IN (
    SELECT id FROM conversation_statuses WHERE name NOT IN ('Open')
  )
RETURNING id;

-- name: get-conversation-by-message-id
SELECT
    c.id,
    c.uuid,
    c.assigned_team_id,
    c.assigned_user_id
FROM conversation_messages m
JOIN conversations c ON m.conversation_id = c.id
WHERE m.id = $1;

-- name: delete-conversation
DELETE FROM conversations WHERE uuid = $1;

-- name: get-conversation-pins
-- $1 = user ID, $2 = conversation UUID. Whether the user pinned the conversation, and how many they pinned.
SELECT
    COUNT(*) FILTER (WHERE c.uuid = $2) > 0 AS pinned,
    COUNT(*) AS total
FROM conversation_pins cp
JOIN conversations c ON c.id = cp.conversation_id
WHERE cp.user_id = $1;

-- name: pin-conversation
INSERT INTO conversation_pins (user_id, conversation_id)
SELECT $1, id FROM conversations WHERE uuid = $2
ON CONFLICT (user_id, conversation_id) DO NOTHING;

-- name: unpin-conversation
DELETE FROM conversation_pins
WHERE user_id = $1 AND conversation_id = (SELECT id FROM conversations WHERE uuid = $2);

-- name: get-pinned-conversation-uuids
SELECT c.uuid
FROM conversation_pins cp
JOIN conversations c ON c.id = cp.conversation_id
WHERE cp.user_id = $1
ORDER BY cp.created_at;

-- name: set-conversation-marks
-- $3 = favorite and $4 = archived, null to keep. $5 = whether the mute changes, to $6.
INSERT INTO conversation_marks (user_id, conversation_id, favorite, archived, muted_until)
SELECT $1, id, COALESCE($3::boolean, false), COALESCE($4::boolean, false), CASE WHEN $5::boolean THEN $6::timestamptz END
FROM conversations WHERE uuid = $2
ON CONFLICT (user_id, conversation_id) DO UPDATE SET
    favorite = COALESCE($3::boolean, conversation_marks.favorite),
    archived = COALESCE($4::boolean, conversation_marks.archived),
    muted_until = CASE WHEN $5::boolean THEN $6::timestamptz ELSE conversation_marks.muted_until END,
    updated_at = NOW()
RETURNING (SELECT uuid FROM conversations WHERE id = conversation_id) AS conversation_uuid, favorite, archived, muted_until;

-- name: get-conversation-marks
SELECT c.uuid AS conversation_uuid, mk.favorite, mk.archived, mk.muted_until
FROM conversation_marks mk
JOIN conversations c ON c.id = mk.conversation_id
WHERE mk.user_id = $1 AND (mk.favorite OR mk.archived OR mk.muted_until > NOW());

-- name: get-conversation-muted-user-ids
SELECT user_id FROM conversation_marks WHERE conversation_id = $1 AND muted_until > NOW();

-- MESSAGE queries.
-- name: delete-message
DELETE FROM conversation_messages WHERE CASE
    WHEN $1 > 0 THEN id = $1
    ELSE uuid = $2
END;

-- name: delete-private-message
-- $1 = message uuid, $2 = conversation uuid, $3 = deleted placeholder text, $4 = sender id, 0 to skip the sender check.
WITH deleted AS (
    UPDATE conversation_messages
    SET content = $3, text_content = $3, updated_at = NOW(),
        meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('deleted_at', NOW())
    WHERE uuid = $1
      AND private = true
      AND meta->>'deleted_at' IS NULL
      AND ($4 = 0 OR sender_id = $4)
      AND conversation_id = (SELECT id FROM conversations WHERE uuid = $2)
    RETURNING id, conversation_id, created_at
),
media_unlink AS (
    UPDATE media SET model_id = 0
    FROM deleted d
    WHERE media.model_type = 'messages' AND media.model_id = d.id
),
preview AS (
    UPDATE conversations c
    SET last_message = $3, updated_at = NOW()
    FROM deleted d
    WHERE c.id = d.conversation_id
      AND NOT EXISTS (
          SELECT 1 FROM conversation_messages m2
          WHERE m2.conversation_id = d.conversation_id
            AND m2.created_at > d.created_at
            AND m2.type != 'activity'
      )
    RETURNING c.id
)
SELECT EXISTS (SELECT 1 FROM preview) AS preview_updated
FROM deleted d;

-- name: revise-whatsapp-message
-- WhatsApp deleted or edited a message of this type: $3 is its text from now on and $4 the meta that says so
-- (deleted_at or edited_at). The first version stays in meta.wa_original. A deleted message changes no more, and
-- an edit older than the one shown is left out.
WITH revised AS (
    UPDATE conversation_messages m
    SET content = $3, text_content = $3, content_type = 'text', updated_at = NOW(),
        meta = (jsonb_build_object('wa_original', jsonb_strip_nulls(jsonb_build_object(
                    'content', m.content, 'content_type', m.content_type, 'transcript', m.meta->'transcript')))
                || COALESCE(m.meta, '{}'::jsonb) || $4::jsonb)
            - CASE WHEN $4::jsonb->>'deleted_at' IS NULL THEN '{}'::text[]
                   ELSE ARRAY['transcript', 'transcript_status', 'reactions'] END
    WHERE m.id = (SELECT id FROM conversation_messages WHERE source_id = $1 AND type = $2::message_type AND private = false ORDER BY id LIMIT 1)
      AND m.meta->>'deleted_at' IS NULL
      AND ($4::jsonb->>'edited_at' IS NULL OR COALESCE(m.meta->>'edited_at', '') <= $4::jsonb->>'edited_at')
    RETURNING m.id, m.uuid, m.conversation_id, m.created_at, m.meta
),
later AS (
    SELECT COUNT(*) FILTER (WHERE m2.type != 'activity') > 0 AS any_message,
           COUNT(*) FILTER (WHERE m2.type != 'activity' AND m2.private = false) > 0 AS any_interaction
    FROM revised r
    JOIN conversation_messages m2 ON m2.conversation_id = r.conversation_id AND (m2.created_at, m2.id) > (r.created_at, r.id)
),
preview AS (
    UPDATE conversations c
    SET last_message = CASE WHEN l.any_message THEN c.last_message ELSE $3 END,
        last_interaction = $3,
        updated_at = NOW()
    FROM revised r, later l
    WHERE c.id = r.conversation_id AND NOT l.any_interaction
)
SELECT r.uuid, c.uuid AS conversation_uuid, r.meta, NOT l.any_message AS preview_updated
FROM revised r
JOIN conversations c ON c.id = r.conversation_id
CROSS JOIN later l;

-- name: get-message-source-ids
SELECT 
    source_id
FROM conversation_messages
WHERE conversation_id = $1
AND type in ('incoming', 'outgoing') and private = false
and source_id > ''
ORDER BY id DESC
LIMIT $2;

-- name: get-previous-messages
SELECT
    m.created_at,
    m.type = 'incoming' AS is_incoming,
    COALESCE(m.content, '') AS content,
    COALESCE(m.text_content, '') AS text_content,
    COALESCE(m.content_type::text, '') AS content_type,
    u.first_name,
    COALESCE(u.last_name, '') AS last_name,
    COALESCE(u.email, '') AS email
FROM conversation_messages m
JOIN conversations c ON c.id = m.conversation_id
JOIN users u ON u.id = m.sender_id
JOIN users ct ON ct.id = c.contact_id
WHERE m.conversation_id = $1
AND m.id < $2
AND m.private = false
AND m.status != 'failed'
AND NOT COALESCE((m.meta->>'continuity_email')::boolean, false)
AND NOT COALESCE((m.meta->>'is_csat')::boolean, false)
AND (
    (m.type = 'incoming' AND m.sender_id = c.contact_id)
    OR (m.type = 'outgoing' AND EXISTS (
        SELECT 1
        FROM jsonb_array_elements_text(COALESCE(m.meta->'to', '[]'::jsonb) || COALESCE(m.meta->'cc', '[]'::jsonb)) AS r(addr)
        WHERE lower(r.addr) = lower(ct.email)
    ))
)
ORDER BY m.id DESC
LIMIT $3;

-- name: get-email-sender-message
SELECT m.type, m.meta
FROM conversation_messages m
JOIN conversations c ON c.id = m.conversation_id
WHERE c.uuid = $1 AND m.private = false AND m.type IN ('incoming', 'outgoing')
ORDER BY (m.type = 'outgoing') DESC, m.id DESC
LIMIT 1;

-- name: get-outgoing-pending-messages
WITH pending AS MATERIALIZED (
    SELECT DISTINCT ON (conversation_id) id
    FROM conversation_messages
    WHERE status = 'pending' AND type = 'outgoing' AND private = false
      AND NOT (conversation_id = ANY($1::INT[]))
    ORDER BY conversation_id, id
)
SELECT
    m.id,
    m.created_at,
    m.updated_at,
    m.status,
    m.type,
    m.content,
    m.text_content,
    m.sender_type,
    m.content_type,
    m.conversation_id,
    m.uuid,
    m.private,
    m.sender_type,
    m.sender_id,
    m.meta,
    c.uuid as conversation_uuid,
    m.content_type,
    m.source_id,
    m.meta,
    ARRAY(SELECT jsonb_array_elements_text(m.meta->'cc')) AS cc,
    ARRAY(SELECT jsonb_array_elements_text(m.meta->'bcc')) AS bcc,
    ARRAY(SELECT jsonb_array_elements_text(m.meta->'to')) AS to,
    c.inbox_id,
    c.uuid as conversation_uuid,
    -- One conversation without a subject would hold back the messages of all.
    COALESCE(c.subject, '') AS subject,
    c.contact_id as message_receiver_id,
    c.reference_number
FROM pending
JOIN conversation_messages m ON m.id = pending.id
INNER JOIN conversations c ON c.id = m.conversation_id
ORDER BY m.id

-- name: get-csat-messages
SELECT m.uuid, m.meta, c.uuid AS conversation_uuid
FROM csat_responses r
JOIN conversations c ON c.id = r.conversation_id
JOIN conversation_messages m ON m.conversation_id = c.id
WHERE r.uuid = $1 AND m.meta->>'csat_uuid' = r.uuid::text;

-- name: get-message
SELECT
    m.id,
    m.created_at,
    m.updated_at,
    m.status,
    m.type,
    m.content,
    m.text_content,
    m.content_type,
    m.conversation_id,
    m.uuid,
    m.private,
    m.sender_type,
    m.sender_id,
    m.meta,
    m.source_id,
    c.uuid as conversation_uuid,
    u.id AS "author.id",
    u.first_name AS "author.first_name",
    u.last_name AS "author.last_name",
    u.email AS "author.email",
    u.avatar_url AS "author.avatar_url",
    u.availability_status AS "author.availability_status",
    u.type AS "author.type",
    u.last_active_at AS "author.last_active_at",
    COALESCE(
        json_agg(
            json_build_object(
                'name', media.filename,
                'content_type', media.content_type,
                'uuid', media.uuid,
                'size', media.size,
                'content_id', media.content_id,
                'disposition', media.disposition
            ) ORDER BY media.filename
        ) FILTER (WHERE media.id IS NOT NULL),
        '[]'::json
    ) AS attachments
FROM conversation_messages m
INNER JOIN conversations c ON c.id = m.conversation_id
JOIN users u ON m.sender_id = u.id
LEFT JOIN media ON media.model_type = 'messages' AND media.model_id = m.id
WHERE m.uuid = $1
GROUP BY
    m.id, m.created_at, m.updated_at, m.status, m.type, m.content, m.uuid, m.private, m.sender_type, c.uuid,
    u.id, u.first_name, u.last_name, u.email, u.avatar_url, u.availability_status, u.type, u.last_active_at
ORDER BY m.created_at;

-- name: get-messages
SELECT
   COUNT(*) OVER() AS total,
   m.id,
   m.created_at,
   m.updated_at,
   m.status,
   m.type,
   m.content,
   m.text_content,
   m.content_type,
   m.conversation_id,
   m.uuid,
   m.private,
   m.sender_id,
   m.sender_type,
   m.meta,
   m.source_id,
   $1::uuid AS conversation_uuid,
   u.id AS "author.id",
   u.first_name AS "author.first_name",
   u.last_name AS "author.last_name",
   u.email AS "author.email",
   u.avatar_url AS "author.avatar_url",
   u.availability_status AS "author.availability_status",
   u.type AS "author.type",
   u.last_active_at AS "author.last_active_at",
   COALESCE(
     (SELECT json_agg(
       json_build_object(
         'name', filename,
         'content_type', content_type,
         'uuid', uuid,
         'size', size,
         'content_id', content_id,
         'disposition', disposition
       ) ORDER BY filename
     ) FROM media
     WHERE model_type = 'messages' AND model_id = m.id),
   '[]'::json) AS attachments
FROM conversation_messages m
JOIN users u ON m.sender_id = u.id
WHERE m.conversation_id = (
   SELECT id FROM conversations WHERE uuid = $1 LIMIT 1
)
AND ($2::boolean IS NULL OR m.private = $2)
AND ($3::text[] IS NULL OR m.type::text = ANY($3))
AND (m.meta IS NULL OR NOT COALESCE((m.meta->>'continuity_email')::boolean, false))
AND (NOT $4::boolean OR NOT COALESCE((m.meta->>'is_csat')::boolean, false))
ORDER BY m.created_at DESC, m.id DESC %s

-- name: insert-message
WITH conversation_id AS (
   SELECT id
   FROM conversations
   WHERE CASE
       WHEN $3 > 0 THEN id = $3
       ELSE uuid = $4
   END
),
inserted_msg AS (
   INSERT INTO conversation_messages (
       "type", status, conversation_id, "content",
       text_content, sender_id, sender_type, private,
       content_type, source_id, meta
   )
   VALUES (
       $1, $2, (SELECT id FROM conversation_id),
       $5, $6, $7, $8, $9, $10, $11, $12
   )
   RETURNING *
)
SELECT * FROM inserted_msg;

-- name: message-exists-by-source-id
SELECT conversation_id
FROM conversation_messages
WHERE source_id = ANY($1::text []);

-- name: update-message-status
UPDATE conversation_messages SET status = $1::message_status, updated_at = NOW()
WHERE uuid = $2 AND NOT ($1 = 'sent' AND status = 'failed');

-- name: mark-message-pending-for-retry
-- Keeping the old wamid or provider_status would let a late webhook re-fail the retried row.
UPDATE conversation_messages m
SET status = 'pending',
    source_id = CASE WHEN inb.channel = 'whatsapp' THEN NULL ELSE m.source_id END,
    meta = (COALESCE(m.meta, '{}'::jsonb)
             - 'provider_status' - 'provider_status_updated_at' - 'provider_sent_at'
             - 'provider_delivered_at' - 'provider_read_at' - 'provider_failed_at'
             - 'provider_failure_reason' - 'wa_send_started_at') || $2::jsonb,
    updated_at = NOW()
FROM conversations c
JOIN inboxes inb ON inb.id = c.inbox_id
WHERE m.uuid = $1 AND c.id = m.conversation_id AND m.status IN ('failed', 'sent');

-- name: update-message-source-id
UPDATE conversation_messages SET source_id = $1 WHERE id = $2;

-- name: update-message-source-id-by-uuid
UPDATE conversation_messages SET source_id = $2, updated_at = NOW() WHERE uuid = $1;

-- name: get-pending-transcript-messages
-- Voice messages whose transcription was queued and never finished (the app stopped meanwhile).
SELECT uuid FROM conversation_messages
WHERE created_at > NOW() - $1::interval
  AND meta->>'transcript_status' = 'pending'
ORDER BY created_at;

-- name: merge-message-meta-by-uuid
UPDATE conversation_messages m
SET meta = COALESCE(m.meta, '{}'::jsonb) || $2::jsonb,
    updated_at = NOW()
FROM conversations c
WHERE m.uuid = $1
  AND c.id = m.conversation_id
RETURNING m.uuid, c.uuid AS conversation_uuid, m.meta;

-- name: apply-whatsapp-message-status
-- Meta guard is monotonic (rank order) and sticky on failure. The enum status only guards against un-failing a failed message.
WITH ranks(status, rank) AS (
  VALUES ('sent', 1), ('delivered', 2), ('read', 3), ('failed', 4)
)
UPDATE conversation_messages m
SET status = CASE WHEN m.status != 'failed' THEN $2::message_status ELSE m.status END,
    meta = CASE
      WHEN COALESCE(m.meta->>'provider_status', '') != 'failed'
       AND COALESCE(
             (SELECT rank FROM ranks WHERE status = ($3::jsonb)->>'provider_status'),
             0
           ) >= COALESCE(
             (SELECT rank FROM ranks WHERE status = m.meta->>'provider_status'),
             0
           )
      THEN COALESCE(m.meta, '{}'::jsonb) || $3::jsonb
      ELSE m.meta
    END,
    updated_at = NOW()
FROM conversations c
WHERE m.source_id = $1
  AND c.id = m.conversation_id
RETURNING m.uuid, c.uuid AS conversation_uuid, m.status, m.meta;

-- name: begin-whatsapp-send
-- Noted right before the message leaves, so a stop of the app halfway does not send it twice.
UPDATE conversation_messages
SET meta = COALESCE(meta, '{}'::jsonb) || jsonb_build_object('wa_send_started_at', NOW()), updated_at = NOW()
WHERE id = $1 AND status = 'pending';

-- name: confirm-whatsapp-send
-- WhatsApp says the message went out, whatever its send here came to. $2 is the WhatsApp ID of a message that never got one,
-- or empty for a message that keeps its own and failed.
UPDATE conversation_messages m
SET status = 'sent',
    source_id = COALESCE(NULLIF($2::text, ''), m.source_id),
    meta = COALESCE(m.meta, '{}'::jsonb)
             - 'provider_status' - 'provider_status_updated_at' - 'provider_failed_at' - 'provider_failure_reason',
    updated_at = NOW()
FROM (SELECT id, status FROM conversation_messages WHERE uuid = $1 AND type = 'outgoing') old
WHERE m.id = old.id
  AND CASE WHEN $2::text = '' THEN m.status = 'failed' ELSE COALESCE(m.source_id, '') = '' END
RETURNING m.id, old.status;

-- name: get-reply-ref-by-uuid
-- The quoted message as a reply shows it: who wrote it, its text and the kind of its first file.
SELECT
    m.uuid,
    m.conversation_id,
    COALESCE(m.source_id, '') AS source_id,
    m.type,
    m.private,
    m.content_type,
    COALESCE(m.content, '') AS content,
    COALESCE(m.text_content, '') AS text_content,
    m.meta,
    m.sender_id,
    TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')) AS author,
    COALESCE(f.content_type, '') AS media_content_type,
    COALESCE(f.filename, '') AS media_filename
FROM conversation_messages m
JOIN users u ON u.id = m.sender_id
LEFT JOIN LATERAL (
    SELECT content_type, filename
    FROM media
    WHERE model_type = 'messages' AND model_id = m.id AND disposition IS DISTINCT FROM 'inline'
    ORDER BY id
    LIMIT 1
) f ON true
WHERE m.uuid = $1;

-- name: get-reply-ref-by-source-id
SELECT
    m.uuid,
    m.conversation_id,
    COALESCE(m.source_id, '') AS source_id,
    m.type,
    m.private,
    m.content_type,
    COALESCE(m.content, '') AS content,
    COALESCE(m.text_content, '') AS text_content,
    m.meta,
    m.sender_id,
    TRIM(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')) AS author,
    COALESCE(f.content_type, '') AS media_content_type,
    COALESCE(f.filename, '') AS media_filename
FROM conversation_messages m
JOIN users u ON u.id = m.sender_id
LEFT JOIN LATERAL (
    SELECT content_type, filename
    FROM media
    WHERE model_type = 'messages' AND model_id = m.id AND disposition IS DISTINCT FROM 'inline'
    ORDER BY id
    LIMIT 1
) f ON true
WHERE m.source_id = $1
ORDER BY m.id
LIMIT 1;

-- name: set-message-reaction
-- Replaces the participant's reaction ($3 is a one-item array) or takes it back ($3 is empty).
-- A non-empty $4 changes nothing unless the participant's reaction is still that emoji.
UPDATE conversation_messages m
SET meta = jsonb_set(
        COALESCE(m.meta, '{}'::jsonb),
        '{reactions}',
        COALESCE(
            (SELECT jsonb_agg(r)
             FROM jsonb_array_elements(
                 CASE WHEN jsonb_typeof(m.meta->'reactions') = 'array' THEN m.meta->'reactions' ELSE '[]'::jsonb END
             ) AS r
             WHERE r->>'from' IS DISTINCT FROM $2::text),
            '[]'::jsonb
        ) || $3::jsonb
    ),
    updated_at = NOW()
FROM conversations c
WHERE m.id = $1
  AND c.id = m.conversation_id
  AND (
       $4::text = ''
    OR EXISTS (
        SELECT 1
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(m.meta->'reactions') = 'array' THEN m.meta->'reactions' ELSE '[]'::jsonb END) AS cur
        WHERE cur->>'from' = $2::text AND cur->>'emoji' = $4::text
    )
  )
RETURNING m.uuid, c.uuid AS conversation_uuid, m.meta;

-- name: get-message-id-by-source-id
SELECT id FROM conversation_messages WHERE source_id = $1 ORDER BY id LIMIT 1;

-- name: get-whatsapp-read-receipt-target
SELECT cm.source_id, c.inbox_id
FROM conversation_messages cm
JOIN conversations c ON c.id = cm.conversation_id
JOIN inboxes i ON i.id = c.inbox_id
WHERE c.uuid = $1
  AND i.channel = 'whatsapp'
  AND ($3::text = '' OR cm.created_at <= (SELECT created_at FROM conversation_messages WHERE conversation_id = c.id AND uuid = NULLIF($3::text, '')::uuid))
  AND cm.type = 'incoming'
  AND COALESCE(cm.source_id, '') != ''
  AND cm.created_at > COALESCE(
        (SELECT last_seen_at FROM conversation_last_seen ls
         WHERE ls.conversation_id = c.id AND ls.user_id = $2),
        'epoch'::timestamptz)
ORDER BY cm.created_at DESC
LIMIT 1;

-- name: update-conversation-last-inbound-at
UPDATE conversations
SET last_inbound_at = GREATEST(last_inbound_at, $2),
    updated_at = CASE WHEN last_inbound_at IS NULL OR last_inbound_at < $2 THEN NOW() ELSE updated_at END
WHERE id = $1
RETURNING contact_id, inbox_id;

-- name: get-contact-window-inbound-at
SELECT MAX(last_inbound_at) FROM conversations WHERE contact_id = $1 AND inbox_id = $2;

-- name: get-latest-open-conversation-by-contact-inbox
-- A contact has a single conversation per inbox, always open, so any status matches.
SELECT id, uuid
FROM conversations
WHERE contact_id = $1
  AND inbox_id = $2
ORDER BY last_interaction_at DESC NULLS LAST, created_at DESC
LIMIT 1;

-- name: clear-message-handoff-form-pending
UPDATE conversation_messages
SET meta = meta || '{"handoff_form_pending": false}'::jsonb, updated_at = NOW()
WHERE uuid = $1 AND COALESCE((meta->>'handoff_form_pending')::boolean, false);

-- name: get-offline-livechat-conversations
SELECT
    c.id,
    c.uuid,
    c.contact_id,
    c.inbox_id,
    c.contact_last_seen_at,
    c.last_continuity_email_sent_at,
    i.linked_email_inbox_id,
    u.email as contact_email,
    u.first_name as contact_first_name,
    u.last_name as contact_last_name,
    c.reference_number,
    c.meta->>'continuity_email_subject' as continuity_email_subject
FROM conversations c
JOIN users u ON u.id = c.contact_id
JOIN inboxes i ON i.id = c.inbox_id
WHERE i.channel = 'livechat'
  AND i.enabled = TRUE
  AND i.linked_email_inbox_id IS NOT NULL
  AND c.contact_last_seen_at IS NOT NULL
  AND c.contact_last_seen_at < NOW() - MAKE_INTERVAL(mins => $1)
  AND EXISTS (
    SELECT 1 FROM conversation_messages cm
    WHERE cm.conversation_id = c.id
      AND cm.created_at > c.contact_last_seen_at
      AND cm.type = 'outgoing'
      AND cm.private = false
      AND (cm.meta IS NULL OR NOT COALESCE((cm.meta->>'continuity_email')::boolean, false))
      AND (cm.meta IS NULL OR NOT COALESCE((cm.meta->>'continuity_emailed')::boolean, false))
  )
  AND u.email > ''
  AND (c.last_continuity_email_sent_at IS NULL
       OR c.last_continuity_email_sent_at < NOW() - MAKE_INTERVAL(mins => $2))
  AND c.inbox_id = $3;

-- name: get-unread-messages
SELECT
    m.id,
    m.created_at,
    m.updated_at,
    m.status,
    m.type,
    m.content,
    m.text_content,
    m.uuid,
    m.private,
    m.sender_id,
    m.sender_type,
    m.meta,
    u.first_name as "sender.first_name",
    u.last_name as "sender.last_name",
    u.type as "sender.type",
    COALESCE((SELECT string_agg(md.filename, ',') FROM media md WHERE md.model_id = m.id AND md.model_type = 'messages'), '') AS attachment_names
FROM conversation_messages m
LEFT JOIN users u ON u.id = m.sender_id
WHERE m.conversation_id = $1
  AND m.created_at > $2
  AND m.type = 'outgoing'
  AND m.private = false
  AND (m.meta IS NULL OR NOT COALESCE((m.meta->>'continuity_email')::boolean, false))
  AND (m.meta IS NULL OR NOT COALESCE((m.meta->>'continuity_emailed')::boolean, false))
ORDER BY m.created_at ASC
LIMIT $3;

-- name: mark-messages-continuity-emailed
UPDATE conversation_messages
SET meta = COALESCE(meta, '{}'::jsonb) || '{"continuity_emailed": true}'::jsonb
WHERE id = ANY($1::int[]);

-- name: update-continuity-email-tracking
UPDATE conversations
SET last_continuity_email_sent_at = NOW(),
    meta = jsonb_set(COALESCE(meta, '{}'::jsonb), '{continuity_email_subject}', to_jsonb($2::text))
WHERE id = $1;

-- name: upsert-conversation-draft
INSERT INTO conversation_drafts (conversation_id, user_id, type, content, meta, updated_at)
VALUES ($1, $2, $3, $4, $5, NOW())
ON CONFLICT (conversation_id, user_id, type)
DO UPDATE SET content = EXCLUDED.content, meta = EXCLUDED.meta, updated_at = NOW()
RETURNING *;

-- name: get-all-user-drafts
SELECT cd.id, cd.conversation_id, cd.user_id, cd.type, cd.content, cd.meta, cd.created_at, cd.updated_at, c.uuid as conversation_uuid
FROM conversation_drafts cd
INNER JOIN conversations c ON cd.conversation_id = c.id
WHERE cd.user_id = $1
ORDER BY cd.updated_at DESC;

-- name: delete-conversation-draft
DELETE FROM conversation_drafts
WHERE conversation_id IN (
  SELECT id FROM conversations
  WHERE ($1 > 0 AND id = $1) OR (NULLIF($2, '')::uuid IS NOT NULL AND uuid = NULLIF($2, '')::uuid)
) AND user_id = $3
AND ($4::text = '' OR type = $4::text);

-- name: delete-stale-drafts
DELETE FROM conversation_drafts
WHERE updated_at < $1;

-- name: insert-mention
INSERT INTO conversation_mentions (conversation_id, message_id, mentioned_user_id, mentioned_team_id, mentioned_by_user_id)
VALUES ($1, $2, $3, $4, $5);

-- name: mark-conversation-unread
WITH target AS (
    SELECT id FROM conversations WHERE uuid = $2
),
last_msg AS (
    SELECT COALESCE((
        SELECT created_at - INTERVAL '1 second'
        FROM conversation_messages
        WHERE conversation_id = target.id AND type = 'incoming'
        ORDER BY created_at DESC LIMIT 1
    ), 'epoch') AS ts
    FROM target
),
read_replies AS (
    UPDATE user_notifications n SET is_read = true, updated_at = NOW()
    FROM conversation_messages m, conversation_last_seen ls
    WHERE n.user_id = $1 AND n.conversation_id = (SELECT id FROM target) AND NOT n.is_read
      AND n.notification_type = ANY($3::user_notification_type[])
      AND m.id = n.message_id
      AND ls.user_id = $1 AND ls.conversation_id = n.conversation_id AND ls.last_seen_at >= m.created_at
)
INSERT INTO conversation_last_seen (user_id, conversation_id, last_seen_at, updated_at)
SELECT $1, (SELECT id FROM target), ts, clock_timestamp() FROM last_msg
ON CONFLICT (conversation_id, user_id)
DO UPDATE SET
    last_seen_at = EXCLUDED.last_seen_at,
    updated_at = GREATEST(conversation_last_seen.updated_at + INTERVAL '1 microsecond', clock_timestamp())
RETURNING last_seen_at, (EXTRACT(EPOCH FROM updated_at) * 1000000)::bigint AS read_version;

-- name: get-active-livechat-conversations-by-agent
SELECT c.uuid, c.contact_id, c.inbox_id
FROM conversations c
JOIN inboxes i ON i.id = c.inbox_id
JOIN users u ON u.id = c.contact_id
WHERE c.assigned_user_id = $1
  AND i.channel = 'livechat'
  AND i.enabled = TRUE
  AND i.deleted_at IS NULL
  AND u.availability_status = 'online'
ORDER BY c.last_interaction_at DESC
LIMIT 50;

-- name: filter-authorized-list-uuids
-- $1: uuids (uuid[])
-- $2: user_id
-- $3: team_ids (int[])
-- $4: has 'conversations:read'
-- $5: has 'conversations:read_all'
-- $6: has 'conversations:read_assigned'
-- $7: has 'conversations:read_team_all'
-- $8: has 'conversations:read_team_inbox'
-- $9: has 'conversations:read_unassigned'
SELECT uuid::text
FROM conversations
WHERE uuid = ANY($1::uuid[])
  AND $4
  AND (
       $5
    OR ($6 AND assigned_user_id = $2)
    OR ($7 AND assigned_team_id = ANY($3::int[]))
    OR ($8 AND assigned_team_id = ANY($3::int[]) AND assigned_user_id IS NULL)
    OR ($9 AND assigned_user_id IS NULL AND assigned_team_id IS NULL)
  );

-- name: get-conversation-uuids-by-contact
SELECT uuid::text
FROM conversations
WHERE contact_id = $1
ORDER BY last_message_at DESC NULLS LAST
LIMIT 200;

-- name: get-conversation-uuids-by-contact-inbox
SELECT uuid::text
FROM conversations
WHERE contact_id = $1 AND inbox_id = $2
ORDER BY last_message_at DESC NULLS LAST
LIMIT 200;

-- name: lock-campaign-delivery
SELECT COALESCE(conversation_uuid::text, '') FROM widget_campaign_deliveries WHERE id = $1 FOR UPDATE;

-- name: complete-campaign-delivery
UPDATE widget_campaign_deliveries
SET conversation_uuid = $2, contact_id = $3, replied = TRUE, opened = TRUE, displayed = TRUE
WHERE id = $1;

-- name: assign-proactive-team
-- The team may have been deleted since the message was set up.
UPDATE conversations SET assigned_team_id = (SELECT id FROM teams WHERE id = $2) WHERE id = $1;

-- name: get-conversation-shared-files
-- The files sent and received in a conversation, newest first, for its "Media, links and docs" panel.
-- Notes, email inline images and deleted messages are left out.
SELECT
   m.uuid AS message_uuid,
   m.created_at,
   m.type,
   m.sender_id,
   TRIM(CONCAT_WS(' ', u.first_name, u.last_name)) AS sender_name,
   md.filename AS name,
   md.content_type,
   md.uuid,
   COALESCE(md.size, 0) AS size,
   COALESCE(md.disposition::text, '') AS disposition
FROM conversation_messages m
JOIN users u ON u.id = m.sender_id
JOIN media md ON md.model_type = 'messages' AND md.model_id = m.id
WHERE m.conversation_id = (SELECT id FROM conversations WHERE uuid = $1 LIMIT 1)
AND NOT m.private
AND m.type IN ('incoming', 'outgoing')
AND md.disposition IS DISTINCT FROM 'inline'
AND m.meta->>'deleted_at' IS NULL
ORDER BY m.created_at DESC, m.id DESC, md.filename
LIMIT $2;

-- name: get-conversation-link-messages
-- The messages with a web address in a conversation, newest first, for the same panel.
SELECT
   m.uuid AS message_uuid,
   m.created_at,
   m.type,
   m.sender_id,
   TRIM(CONCAT_WS(' ', u.first_name, u.last_name)) AS sender_name,
   m.text_content
FROM conversation_messages m
JOIN users u ON u.id = m.sender_id
WHERE m.conversation_id = (SELECT id FROM conversations WHERE uuid = $1 LIMIT 1)
AND NOT m.private
AND m.type IN ('incoming', 'outgoing')
AND m.text_content ~* '(https?://|www\.)[^[:space:]]'
AND m.meta->>'deleted_at' IS NULL
ORDER BY m.created_at DESC, m.id DESC
LIMIT $2;

-- name: list-shared-files
-- The photos, videos and documents of every conversation the agent can read, for the "Media" screen.
-- $1 to $8 are the agent's read permissions, $9 the kind ('media' or 'docs'), $10 the term ('' for everything),
-- $11 its pattern and $12 who sent it ('me', 'others' or ''). The page's cursor, order and size are added in code.
SELECT
   md.id AS position,
   m.uuid AS message_uuid,
   m.created_at,
   m.type,
   m.sender_id,
   TRIM(CONCAT_WS(' ', u.first_name, u.last_name)) AS sender_name,
   COALESCE(u.avatar_url, '') AS sender_avatar_url,
   COALESCE(m.text_content, '') AS text_content,
   conversations.uuid AS conversation_uuid,
   TRIM(CONCAT_WS(' ', ct.first_name, ct.last_name)) AS contact_name,
   (inboxes.channel = 'whatsapp' AND COALESCE(m.source_id, '') LIKE 'wamid.%%' AND COALESCE((
      SELECT MAX(c2.last_inbound_at) FROM conversations c2
      WHERE c2.contact_id = conversations.contact_id AND c2.inbox_id = conversations.inbox_id
   ) > NOW() - INTERVAL '24 hours', FALSE)) AS can_reply,
   CASE WHEN jsonb_typeof(m.meta->'reactions') = 'array' THEN m.meta->'reactions' ELSE '[]'::jsonb END AS reactions,
   md.filename AS name,
   md.content_type,
   md.uuid,
   COALESCE(md.size, 0) AS size,
   COALESCE(md.disposition::text, '') AS disposition
FROM conversation_messages m
JOIN conversations ON conversations.id = m.conversation_id
JOIN inboxes ON inboxes.id = conversations.inbox_id
JOIN users u ON u.id = m.sender_id
JOIN users ct ON ct.id = conversations.contact_id
JOIN media md ON md.model_type = 'messages' AND md.model_id = m.id
WHERE NOT m.private
  AND m.type IN ('incoming', 'outgoing')
  AND m.meta->>'deleted_at' IS NULL
  AND md.disposition IS DISTINCT FROM 'inline'
  -- Stickers, voice messages and audio are left out, as WhatsApp leaves them out.
  AND md.content_type NOT ILIKE 'audio/%%'
  AND md.content_type NOT ILIKE 'image/webp%%'
  AND ($9 = 'media') = (md.content_type ~* '^(video/|image/(jpe?g|png|gif|avif|bmp|svg\+xml)\y)')
  AND (
       $10 = ''
    OR translate(lower(CONCAT_WS(' ', u.first_name, u.last_name, ct.first_name, ct.last_name)), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
       LIKE translate(lower($11), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') ESCAPE '\'
    OR translate(lower(CONCAT_WS(' ', m.text_content, md.filename)), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
       LIKE translate(lower($11), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') ESCAPE '\'
  )
  AND ($12 = '' OR ($12 = 'me') = (m.type = 'outgoing' AND m.sender_id = $1))
  AND $2
  AND (
       $3
    OR ($4 AND conversations.assigned_user_id = $1)
    OR ($5 AND conversations.assigned_team_id = ANY($8::int[]))
    OR ($6 AND conversations.assigned_team_id = ANY($8::int[]) AND conversations.assigned_user_id IS NULL)
    OR ($7 AND conversations.assigned_user_id IS NULL AND conversations.assigned_team_id IS NULL)
  )
  %s;

-- name: list-shared-link-messages
-- The messages with a web address of every conversation the agent can read, for the same screen.
-- The parameters are those of list-shared-files, without the kind.
SELECT
   m.id AS position,
   m.uuid AS message_uuid,
   m.created_at,
   m.type,
   m.sender_id,
   TRIM(CONCAT_WS(' ', u.first_name, u.last_name)) AS sender_name,
   COALESCE(u.avatar_url, '') AS sender_avatar_url,
   m.text_content,
   conversations.uuid AS conversation_uuid,
   TRIM(CONCAT_WS(' ', ct.first_name, ct.last_name)) AS contact_name,
   (inboxes.channel = 'whatsapp' AND COALESCE(m.source_id, '') LIKE 'wamid.%%' AND COALESCE((
      SELECT MAX(c2.last_inbound_at) FROM conversations c2
      WHERE c2.contact_id = conversations.contact_id AND c2.inbox_id = conversations.inbox_id
   ) > NOW() - INTERVAL '24 hours', FALSE)) AS can_reply
FROM conversation_messages m
JOIN conversations ON conversations.id = m.conversation_id
JOIN inboxes ON inboxes.id = conversations.inbox_id
JOIN users u ON u.id = m.sender_id
JOIN users ct ON ct.id = conversations.contact_id
WHERE NOT m.private
  AND m.type IN ('incoming', 'outgoing')
  AND m.meta->>'deleted_at' IS NULL
  AND m.text_content ~* '(https?://|www\.)[^[:space:]]'
  AND (
       $9 = ''
    OR translate(lower(CONCAT_WS(' ', u.first_name, u.last_name, ct.first_name, ct.last_name, m.text_content)), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc')
       LIKE translate(lower($10), 'áàâãäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc') ESCAPE '\'
  )
  AND ($11 = '' OR ($11 = 'me') = (m.type = 'outgoing' AND m.sender_id = $1))
  AND $2
  AND (
       $3
    OR ($4 AND conversations.assigned_user_id = $1)
    OR ($5 AND conversations.assigned_team_id = ANY($8::int[]))
    OR ($6 AND conversations.assigned_team_id = ANY($8::int[]) AND conversations.assigned_user_id IS NULL)
    OR ($7 AND conversations.assigned_user_id IS NULL AND conversations.assigned_team_id IS NULL)
  )
  %s;

-- name: get-last-messages
-- The message each conversation's last_message came from, with its first file, for the app's list.
-- last_message_at is the date of that message. Others may have the same one: a proactive message and the reply that
-- opened the chat, told apart by the sender, or messages imported from the same second, of which the first counts.
SELECT
    c.uuid AS conversation_uuid,
    c.contact_last_seen_at,
    c.assigned_user_id,
    c.assigned_team_id,
    m.uuid,
    m.type,
    m.private,
    m.status,
    COALESCE(m.meta->>'provider_status', '') AS provider_status,
    m.sender_id,
    m.sender_type,
    m.created_at,
    COALESCE(f.content_type, '') AS content_type,
    COALESCE(f.filename, '') AS file_name,
    COALESCE(f.files, 0) AS files
FROM conversations c
JOIN LATERAL (
    SELECT id, uuid, type, private, status, meta, sender_id, sender_type, created_at
    FROM conversation_messages
    WHERE conversation_id = c.id
      AND created_at <= c.last_message_at
      AND NOT COALESCE((meta->>'continuity_email')::boolean, false)
    ORDER BY created_at DESC, sender_type = c.last_message_sender DESC, id
    LIMIT 1
) m ON true
LEFT JOIN LATERAL (
    SELECT content_type, filename, COUNT(*) OVER () AS files
    FROM media
    WHERE model_type = 'messages' AND model_id = m.id AND disposition IS DISTINCT FROM 'inline'
    ORDER BY id
    LIMIT 1
) f ON true
WHERE c.uuid = ANY($1::uuid[]);

-- name: get-inbox-personas
SELECT id, first_name, last_name FROM inbox_personas WHERE inbox_id = $1 ORDER BY id LIMIT $2;

-- name: lock-inbox-personas
SELECT pg_advisory_xact_lock(hashtext('inbox_personas'), $1::int);

-- name: get-taken-persona-names
SELECT first_name FROM inbox_personas
UNION
SELECT first_name FROM users WHERE type IN ('agent', 'ai_assistant');

-- name: insert-inbox-persona
INSERT INTO inbox_personas (inbox_id, first_name, last_name) VALUES ($1, $2, $3) RETURNING id;

-- name: get-persona-candidate
SELECT id, uuid, contact_id, inbox_id, created_at AS engaged_at FROM conversations WHERE uuid = $1;

-- name: get-conversation-persona
SELECT
    c.uuid AS conversation_uuid,
    p.id AS "persona.id",
    p.first_name AS "persona.first_name",
    p.last_name AS "persona.last_name",
    COALESCE(f.id, 0) AS "first.id",
    COALESCE(f.first_name, '') AS "first.first_name",
    COALESCE(f.last_name, '') AS "first.last_name",
    cp.assigned_at,
    cp.transferred_at
FROM conversation_personas cp
JOIN conversations c ON c.id = cp.conversation_id
JOIN inbox_personas p ON p.id = cp.persona_id
LEFT JOIN inbox_personas f ON f.id = cp.first_persona_id
WHERE c.uuid = $1;

-- name: get-contact-personas
SELECT
    c.uuid AS conversation_uuid,
    p.id AS "persona.id",
    p.first_name AS "persona.first_name",
    p.last_name AS "persona.last_name",
    COALESCE(f.id, 0) AS "first.id",
    COALESCE(f.first_name, '') AS "first.first_name",
    COALESCE(f.last_name, '') AS "first.last_name",
    cp.assigned_at,
    cp.transferred_at
FROM conversation_personas cp
JOIN conversations c ON c.id = cp.conversation_id
JOIN inbox_personas p ON p.id = cp.persona_id
LEFT JOIN inbox_personas f ON f.id = cp.first_persona_id
WHERE c.contact_id = $1 AND c.inbox_id = $2;

-- name: get-contact-last-persona
SELECT cp.persona_id
FROM conversation_personas cp
JOIN conversations c ON c.id = cp.conversation_id
WHERE c.contact_id = $1 AND c.inbox_id = $2 AND c.id <> $3
ORDER BY cp.assigned_at DESC, c.id DESC
LIMIT 1;

-- name: get-conversations-missing-persona
-- Conversations a teammate was assigned to or replied in. Invitations and continuity emails are not replies.
SELECT c.id, c.uuid, c.contact_id, c.inbox_id, COALESCE(reply.created_at, NOW()) AS engaged_at
FROM conversations c
LEFT JOIN LATERAL (
    SELECT MIN(m.created_at) AS created_at
    FROM conversation_messages m
    WHERE m.conversation_id = c.id
      AND m.type = 'outgoing'
      AND m.private = false
      AND m.meta->>'proactive_sender' IS NULL
      AND NOT COALESCE((m.meta->>'continuity_email')::boolean, false)
) reply ON true
WHERE c.contact_id = $1
  AND c.inbox_id = $2
  AND (c.assigned_user_id IS NOT NULL OR reply.created_at IS NOT NULL)
  AND NOT EXISTS (SELECT 1 FROM conversation_personas cp WHERE cp.conversation_id = c.id)
ORDER BY c.created_at, c.id;

-- name: insert-conversation-persona
INSERT INTO conversation_personas (conversation_id, persona_id, first_persona_id, assigned_at, transferred_at)
VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (conversation_id) DO NOTHING;

-- name: settle-conversation-persona
UPDATE conversation_personas
SET transferred_at = NOW()
WHERE conversation_id = (SELECT id FROM conversations WHERE uuid = $1) AND transferred_at > NOW();
