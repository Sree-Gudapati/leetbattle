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
