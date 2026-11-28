---
id: US-9-T-2
story: US-9
sprint: 4
assignee: tyler-ham05
estimate_hours: 3
---

# Build a join with code screen

## Description
Serves US-9 (Multiple lobbies #142). Build a "Join with Code" screen with input validation and clear error states (invalid code, lobby full, game already started). Support joining via shareable link or deep link (e.g. game://join/ABCD).

Out of scope:
- Modifiying the lobbyservice to support multiple lobbies (should be handled by US-8-T-1)

## Specs
(service/LobbyService)
- Create boilerplate for supporting a REST server (copy from Code or GameService)
- Create an endpoint GET /lobby/{id} that can fetches a lobby websocket url from a code. If the lobby does not exist, send 404
{frontend/app/lobby}
- A new route should be included that displays the lobby page for a specific lobby code (eg lobby/1234)
- Navigating to any route with a code should hit GET /lobby/{id}
- Any route that returns an error should immediately navigate to the home page
(frontend/app/join)
- Create a page that contians a text box that supports a 4 character code and a submit button
- Submit button should query GET /lobby/{id}, displaying error codes or Lobby not found message depending on response

## Requirements
- Changes should be isolated to frontend/app/join, frontend/test, and service/LobbyService
- The lobby/join endpoint should accept the potentially lobby code as a path parameter
- The lobby/join endpoint should return a 400 if the code is malformatted (wrong amount of charaters)
- Navigating to lobby/{id} should be authentication enforced (testing might )
- The join page should use the styling rules for the rest of the application
- The lobby code field should only accept 4 alphanumbericcharacters, with each character being in its own box.
- The port exposure for the new lobby REST API should be consistent with the rest of the service projects

## Acceptance criteria
1. A user should be able to navigate to the join lobby page
2. A user should be able to input a 4 character code on the join lobby page and press submit
3. Pressing the submit button with a valid lobby code should navigate to /lobby/{lobbyCode}
4. Pressing the submit button with an invalid lobby code should display the appropriate error
