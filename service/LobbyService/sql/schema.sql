-- Run against the lobby_service database.
\c lobby_service

CREATE TABLE IF NOT EXISTS lobby_members (
	user_id TEXT PRIMARY KEY,
	-- US-9-T-1: the lobby this member is in, so seats are counted per lobby.
	lobby_code CHAR(4) NOT NULL,
	display_name VARCHAR(24) NOT NULL,
	team CHAR(1) CHECK (team IN ('a', 'b')),
	joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS lobby_members_team_idx ON lobby_members (team);

-- US-9-T-1 follow-up: CREATE TABLE IF NOT EXISTS skips a table that already
-- exists, so a database from before hosting has no lobby_code. Add it there.
-- Seats saved before hosting belong to no lobby (seats only last while a
-- player is in one), so they're removed, then lobby_code is made required as
-- in a new database. Safe to run again: it changes nothing once it has run.
ALTER TABLE lobby_members ADD COLUMN IF NOT EXISTS lobby_code CHAR(4);
DELETE FROM lobby_members WHERE lobby_code IS NULL;
ALTER TABLE lobby_members ALTER COLUMN lobby_code SET NOT NULL;
