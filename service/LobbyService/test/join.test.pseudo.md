### US-9-2 Join match tests
Implement the GET lobby/join/[code] endpoint which validates the existance of a lobby
- If the code is malformed, return 400 Not Found
- If the lobby exists, return 200 OK
- If the lobby does not exist, return 404 Not Found