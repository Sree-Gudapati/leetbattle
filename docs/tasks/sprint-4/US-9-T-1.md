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


## Files Touched
- New:
  - `frontend/app/lobby/[code]/page.tsx`
  - `frontend/app/lobby/host-lobby.ts`
  - `frontend/app/lobby/lobby-room.tsx`
  - `frontend/test/host-lobby-pseudo.md`
  - `frontend/test/host-lobby.test.tsx`
  - `frontend/test/host-lobby-room.test.tsx`
  - `frontend/test/host-lobby-socket.test.tsx`
  - `service/GameService/test/host-lobby-pseudo.md`
  - `service/LobbyService/test/helpers.ts`
  - `service/LobbyService/test/host-lobby-pseudo.md`
  - `service/LobbyService/test/host-lobby.test.ts`
- Updated:
  - `frontend/app/_home/components/home-actions.tsx`
  - `frontend/app/lobby/page.tsx`
  - `frontend/app/lobby/socket-context.tsx`
  - `frontend/test/lobby-arena.test.tsx`
  - `frontend/test/lobby-slider.test.tsx`
  - `frontend/test/lobby.test.tsx`
  - `frontend/test/match-screens-polish.test.tsx`
  - `service/GameService/src/server.ts`
  - `service/GameService/src/service.ts`
  - `service/GameService/test/service.test.ts`
  - `service/LobbyService/scripts/dev-bots.ts`
  - `service/LobbyService/sql/schema.sql`
  - `service/LobbyService/src/lobby-state.ts`
  - `service/LobbyService/src/postgres-lobby-store.ts`
  - `service/LobbyService/src/server.ts`
  - `service/LobbyService/test/server.test.ts`

## Specs

### Drawing the code
The server runs this when a lobby is created. A client never picks a code.

1. Draw four characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`. No `I`, `O`, `0` or `1`, which are easy to mix up.
2. Insert the lobby with `ON CONFLICT (code) DO NOTHING`.
3. No row written means the code is taken. Start again from step 1. Checking first instead would cause a race, with two lobbies both being told that the same code is free.
4. The request will fail after a fixed number of attempts so nothing loops forever if codes ever stop being freed.

Codes are uppercase everywhere the server sees them. In the database, in socket URLs and in namespace names. Socket.IO treats `/lobby/abcd` and `/lobby/ABCD` as two different namespaces. The server never accepts a lowercase code. A player may still type or paste one, and the screen uppercases it before using it. If a user types `abcd` it will be uppercased to `ABCD` and lead to the same lobby.

### Hosting
- `POST /lobby` on LobbyService creates a lobby and answers with its code.
- The login token goes in the `Authorization: Bearer` header. The server reads who the player is from that token, never from the request body.
- The creator is the host and the first member. They are counted as not connected until their socket arrives. The usual disconnect grace period still applies from before. If the host never ends up joining a lobby, the lobby gets closed.
- The lobby stores its host. Nothing reads the host off join order.
- A player already in a lobby cannot host. `POST /lobby` refuses them with `already-in-lobby`, and the lobby they are in is unchanged.

### Connecting to a lobby
- Each lobby has its own socket URL, `/lobby/<code>`, and a socket connects to that URL with the token. The host's own socket does this too. The code travels in the URL, not in the connection payload.
- One Socket.IO namespace per lobby, matched on four uppercase characters of the code alphabet, so a lobby's events reach only its own players.
- The server keeps no namespace for a lobby that has nobody in it. An empty one is discarded and made again when the next player arrives. A lobby that sits empty through a match costs nothing while it waits.
- A URL that is not four uppercase characters of the code alphabet is not a lobby URL at all, lowercase included. Socket.IO will turn it away before any of this runs. The screen checks the shape of a code before it connects, so a player sees a real answer rather than that one.
- The connection is refused with `unknown-lobby` when no lobby has that code. With `lobby-full` when every seat is taken and the player is not already a member. With `match-started` when its countdown has begun or its match is already running.
- A lobby stops taking players the moment its countdown starts. A player who arrives part way through a start cannot change the roster, clear everyone's ready state or cancel a start the lobby is already committed to.
- A refusal happens while the socket is still connecting, in the same place the token is checked. A refused player never reaches the lobby, never gets a member row and never shows up on anyone's roster, so there is nothing to undo.
- The block is held in memory from the countdown reaching zero until `PUT /game` answers, since the lobby has no match recorded for that stretch. A start that fails clears the block and the lobby takes players again.
- One account belongs to one lobby at a time. Connecting to a second lobby's URL leaves the first. The socket for each player is tracked across every lobby, not inside one, so the old connection is dropped wherever it was.
- Every existing event keeps its name and acts on the lobby whose URL the socket connected to. `lobby:state` gains the code, and `lobby:ready-for-match` carries it instead of the word `main`.
- Each lobby owns its own state, countdown and match-start flag, which today are one set of values for the whole service.

### Closing a lobby
- A lobby closes once no members are left or once the match has ended and 5 minutes have passed. Closing deletes it and kicks its members. Its code becomes available to later lobbies.
- When the host leaves, the host becomes whoever has been in the lobby longest. The lobby closes if nobody is left.
- A match starting is the exception. The lobby keeps its code and sits empty while the match runs, so a friend arriving late is told the match started rather than being told that they heir code is wrong or to ensure they dont get dropped in some other random lobby.
- LobbyService holds the code until 5 minutes after the match is due to end, then closes the lobby. `PUT /game` answers with when the match ends alongside the `gameId`, so the length stays in GameService and a later game mode changes it there. A match that finishes early holds its code a little longer, which costs nothing.

### Database
- A new `lobbies` table. The code as primary key, the host, the team size, when it was created, and when its match is due to end, empty until one starts. That last column is what refuses a connection with `match-started`, and what says when the lobby can close.
- `lobby_members` gains its lobby's code, a foreign key that cascades on delete. `user_id` stays its primary key, which is what keeps a player in one lobby.
- Team size lives on the lobby, so a restart restores capacity along with the members.
- Seat and team counts are taken per lobby. The single global advisory lock becomes one lock per lobby, so two lobbies never wait on each other.
- `sql/schema.sql` gains the new shape, with `lobby_members.lobby_code` as `NOT NULL`. A fresh database is only ever created alongside this code, so that is safe.
- Altering a database that already exists is a separate PR. There the column has to arrive nullable first, because today's LobbyService inserts a member with only a user id and a name.

### Lobby screens
- The home screen gains a **Host Lobby** button, separate from the existing **Lobby** button. Host Lobby posts to LobbyService, then opens `/lobby/<code>`. A failed request leaves the player on the home screen with an error, which says so when they are already in a lobby.
- The existing **Lobby** button still opens `/lobby`, which willbe removed or repurposed soon. In this task `/lobby` holds no lobby and opens no socket.
- The lobby itself moves to `/lobby/<code>`. The lobby page uppercases the code in its route and builds its socket URL from that, so `/lobby/abcd` connects to the `ABCD` lobby. The page shows the code in uppercase too. A player holds a connection only while they are on a lobby page.
- Every member of the lobby sees its code, with a button that copies it to the clipboard.
- Opening a lobby that no longer exists says so, with the way back to the home screen. So does opening one that has already started its match.

## Requirements
- Capacity comes from the lobby's own team size, never from counting the player list.
- The maximum allowed players per team is enforced as per the team size from the lobby. 
- Every existing lobby rule carries over unchanged, just per lobby now.
- The 48 existing LobbyService tests are updated to host a lobby and connect to that lobby's URL. No test may assume a lobby exists before one is created.
- Nothing holds a socket unless it is in a lobby. A player on the home screen or `/lobby` and a player whose match has started are all connected to nothing.

## Acceptance criteria
1. Hosting creates a lobby, puts the creator in it as host, and answers with its code.
2. The code is four characters from the unambiguous alphabet, and every member of the lobby can see it.
3. Two lobbies that open at the same time never hold the same code.
4. Two lobbies run at once without touching each other. Seats, teams, ready states and countdowns are each lobby's own.
5. A closed lobby's code stops resolving, and a later lobby can draw it.
6. When the host leaves, the host is handed to the member who has been in the lobby longest, or the lobby closes if nobody is left.
7. A host who never connects loses the lobby once the grace runs out.
8. Connecting to the URL of a code no lobby has is refused, as is connecting to a full one.
9. A player connecting to a second lobby's URL is no longer in the first lobby.
10. Connecting to the URL of a lobby whose match has started is refused as started, not as unknown.
11. A player connecting while a lobby counts down is refused as started, and the countdown runs on uninterrupted.
12. Each lobby has its own socket URL. An event sent in one lobby never reaches a socket connected to another.
