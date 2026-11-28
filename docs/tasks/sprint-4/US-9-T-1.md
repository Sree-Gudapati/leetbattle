---
id: US-9-T-1
story: US-9
sprint: 4
assignee: Sree-Gudapati
estimate_hours: 6
---

# Host a lobby and get a join code

## Description
Serves US-9 Multiple Lobbies. LobbyService currently runs one hardcoded lobby. A single `LobbyState`, a room named `lobby:main`, and `lobby_members` rows that never say which lobby they belong to. In this PR, a player will be able to create a lobby and share a code to allow others to join that lobby. That lobby keeps its own seats, teams, ready states and countdown. Hosting makes the host explicit instead of inferring it from join order. Out of scope changes are the Join with Code screen, its validation and its share links (task 2). Public lobbies and the lobby list (task 3). A lobby that lasts past one match. QueueService, auth and the match itself are untouched. GameService gains one field on an existing response and nothing else.


## Specs

### Drawing the code
The server runs this when a lobby is created. A client never picks a code.

1. Draw four characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`. No `I`, `O`, `0` or `1`, which are easy to mix up.
2. Insert the lobby with `ON CONFLICT (code) DO NOTHING`.
3. No row written means the code is taken, so draw again from step 1. Checking first instead would race, with two lobbies both told the same code is free.
4. Fail the request after a fixed number of attempts, so nothing loops forever if codes ever stop being freed.

Codes are stored uppercase and compared case-insensitively, so `abcd` and `ABCD` are the same lobby.

### Hosting
- `POST /lobby` on LobbyService creates a lobby and answers with its code.
- The login token goes in the `Authorization: Bearer` header. The server reads who the player is from that token, never from the request body.
- The creator is the host and the first member, counted as not connected until their socket arrives. The usual disconnect grace period still applied. If the host never ends up joining a lobby, the lobby gets closed.
- The lobby stores its host. Nothing reads the host off join order.

### Connecting to a lobby
- A socket sends the code next to the token when it connects. The host's own socket does this too.
- The connection is refused with `unknown-lobby` when no lobby has that code, `lobby-full` when every seat is taken, `match-starting` when that lobby is starting a match, and `match-started` when its match is already running.
- A lobby stops taking players the moment its countdown starts. A player who arrives part way through a start cannot change the roster, clear everyone's ready state and cancel a start the lobby is already committed to.
- A refusal happens while the socket is still connecting, in the same place the token is checked. A refused player never joins the room, never gets a member row and never reaches anyone's roster, so there is nothing to undo.
- The block is held in memory from the countdown reaching zero until `PUT /game` answers, since the lobby has no match recorded for that stretch. A start that fails clears the block and the lobby takes players again.
- A match will be checked if it is running by looking at its entry in the match db. A new column will be added to hold the lobby code. 
- One account belongs to one lobby at a time. Connecting with a second code leaves the first.
- Each lobby has its own room, `lobby:<code>`. A lobbies updates only reach its own players.
- Every existing event keeps its name and acts on the connected lobby. `lobby:state` gains the code, and `lobby:ready-for-match` carries it instead of the word `main`.

### Closing a lobby
- A lobby closes once no members are left or once the match has ended and 5 minutes has passed. Closing deletes it and kicks its members. Its code becomes available to later lobbies.
- When the host leaves, the host becomes whoever has been in the lobby longest. The lobby closes if nobody is left.
- A match starting is the exception. The lobby keeps its code and sits empty while the match runs, so a friend arriving late is told the match started rather than that their code is wrong.
- LobbyService holds the code until the match is due to end, then closes the lobby. `PUT /game` answers with when the match ends alongside the `gameId`, so the length stays in GameService and a later game mode changes it there. A match that finishes early holds its code a little longer, which costs nothing.

### Database
- A new `lobbies` table. The code as primary key, the host, the team size, when it was created, and when its match is due to end, empty until one starts. That last column is what refuses a connection with `match-started`, and what says when the lobby can close.
- `lobby_members` gains its lobby's code, a foreign key that cascades on delete. `user_id` stays its primary key, which is what keeps a player in one lobby.
- Team size lives on the lobby, so a restart restores capacity along with the members.
- Seat and team counts are taken per lobby. The single global advisory lock becomes one lock per lobby, so two lobbies never wait on each other.
- `sql/schema.sql` gains the new shape, with `lobby_members.lobby_code` as `NOT NULL`. A fresh database is only ever created alongside this code, so that is safe.
- Altering a database that already exists is a separate PR. There the column has to arrive nullable first, because today's LobbyService inserts a member with only a user id and a name.

### Lobby screens
- `/lobby` is an entry screen with a **Host Game** button. The lobby itself moves to `/lobby/<code>`, where task 2's code box and links will send players.
- Host Game posts to LobbyService, then opens `/lobby/<code>`. A failed request leaves the player on `/lobby` with an error.
- Every member of the lobby sees its code, with a button that copies it to the clipboard.
- Opening a lobby that no longer exists says so, with the way back to `/lobby`. So does opening one that has already started its match.

## Requirements
- Capacity comes from the lobby's own team size, never from counting the player list.
- `MAX_TEAM_SIZE` stays 3.
- Every existing lobby rule carries over unchanged, now per lobby. One-step seat join, slide to ready, ready clearing whenever the roster changes, the disconnect grace, and host-only team size.
- The 66 existing LobbyService tests are updated to host a lobby and connect with its code. No test may assume a lobby exists before one is created.

## Acceptance criteria
1. Hosting creates a lobby, puts the creator in it as host, and answers with its code.
2. The code is four characters from the unambiguous alphabet, and every member of the lobby can see it.
3. Two lobbies that open at the same time never hold the same code.
4. Two lobbies run at once without touching each other. Seats, teams, ready states and countdowns are each lobby's own.
5. A closed lobby's code stops resolving, and a later lobby can draw it.
6. When the host leaves, the host is handed to the member who has been in the lobby longest, or the lobby closes if nobody is left.
7. A host who never connects loses the lobby once the grace runs out.
8. Connecting with a code no lobby has is refused, as is connecting to a full one.
9. A player connecting to a second lobby is no longer in the first.
10. Connecting with the code of a lobby whose match has started is refused as started, not as unknown.
11. A player connecting while a lobby counts down is refused, and the countdown runs on uninterrupted.
