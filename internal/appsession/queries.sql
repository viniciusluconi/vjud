-- name: insert-app-session
INSERT INTO app_sessions (user_id, token_hash, platform, device_name, device_model, app_version, expires_at)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING id, created_at, user_id, platform, device_name, device_model, app_version, last_used_at, expires_at;

-- name: get-app-session-by-token
SELECT id, created_at, user_id, platform, device_name, device_model, app_version, last_used_at, expires_at
FROM app_sessions
WHERE token_hash = $1 AND expires_at > now();

-- name: get-user-app-sessions
SELECT id, created_at, user_id, platform, device_name, device_model, app_version, last_used_at, expires_at
FROM app_sessions
WHERE user_id = $1 AND expires_at > now()
ORDER BY last_used_at DESC, id DESC;

-- name: renew-app-session
UPDATE app_sessions SET last_used_at = now(), expires_at = $2, updated_at = now() WHERE id = $1;

-- name: delete-app-session
DELETE FROM app_sessions WHERE id = $1 AND user_id = $2 RETURNING id;

-- name: delete-user-app-sessions
DELETE FROM app_sessions WHERE user_id = $1;

-- name: delete-expired-app-sessions
DELETE FROM app_sessions WHERE expires_at <= now();
