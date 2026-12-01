// US-9-T-1

 // The home screen has a Host Lobby button
 //  - The home screen should show a Host Lobby button, separate from the existing Lobby button (create a new button, do not repurpose the existing one)
 //  - Host Lobby should sit in the home menu after Ladder and before Settings
 //  - Hovering Host Lobby should select it like the other options
 //  - Arrow down from Ladder should select Host Lobby

 // Host Lobby creates the lobby and opens it
 //  - Clicking Host Lobby should send a POST to LobbyService carrying the login token
 //  - When the host request answers with a code, the player should be sent to /lobby/<that code>
 //  - When the host request fails, the player should still be on the home screen
 //  - When the host request fails, the home screen should show an error
 //  - When the host request is refused as already-in-lobby, the home screen should say the player is already in a lobby

 // The lobby screen shows its code (AC 2)
 //  - Opening /lobby/abcd should show the code as ABCD
 //  - Clicking the copy button should write that code to the clipboard

 // The lobby socket uses the lobby's own URL (AC 12)
 //  - Opening /lobby/<code> should connect the socket to that lobby's URL, carrying the token
 //  - Opening /lobby/abcd should connect the socket to the ABCD lobby's URL, not the lowercase one
 //  - The /lobby page should open no socket at all

 // A lobby that cannot be joined says why
 //  - When the connection is refused as unknown-lobby, the page should say the lobby no longer exists
 //  - When the connection is refused as unknown-lobby, the page should show a button to return back to the home page
 //  - When the connection is refused as match-started, the page should say the match has already started
 //  - When the connection is refused as lobby-full, the page should say the lobby is full
