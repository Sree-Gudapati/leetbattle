# Upgrading an existing lobby_service database (US-9-T-1 follow-up)

(Each test builds a lobby_members table the way it was before hosting, in its
own Postgres schema, and runs sql/schema.sql there. The real table is untouched.)

## A lobby_members table from before hosting
- Running the schema should add the lobby_code column
- The added lobby_code column should not allow empty values, as in a new database
- Seats saved before hosting (which belong to no lobby) should be removed
- Running the schema again should keep seats that have a lobby code
