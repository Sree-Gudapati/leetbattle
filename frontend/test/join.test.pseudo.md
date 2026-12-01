### US-9-2 Join match tests
Render the join page
- User should be able to type 4 characters into a join lobby field
- User should only be able to type alphanumeric characters
- On submit, user should make a call to the lobbyservice endpoint /lobby/join/[code]
    - The endpoint should be called with the correct path parameter
    - If the response is a 200, then navigate to lobby/[code]
    - If the response is a 404, display in red text, "Lobby not found, please try again"
    - If the response is any other error, display "Failed to communicate with server, please try again

