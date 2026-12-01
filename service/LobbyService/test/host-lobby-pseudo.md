// US-9-T-1

 // Hosting creates a lobby and answers with its code (AC 1)
 //  - A POST /lobby carrying a valid login token should answer with a code of four characters from 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
 //  - After a POST /lobby, the created lobby should name the caller as its host
 //  - A POST /lobby with no Authorization header should be rejected as unauthorized
 //  - When every redraw is used up because each drawn code is taken, the POST should fail rather than keep drawing

 // A browser can host from the frontend's origin
 //  - The preflight for POST /lobby from an allowed origin should answer with that origin allowed
 //  - The POST /lobby response to an allowed origin should carry that origin as allowed

 // The code is uppercase only (AC 2)
 //  - A socket connecting to a lobby's URL with the code in lowercase should be turned away, even though the uppercase spelling is an open lobby

 // Two lobbies never hold the same code (AC 3)
 //  - When the code generator first returns a code an open lobby already holds, hosting should answer with a different free code

 // Two lobbies run at once without touching each other (AC 4)
 //  - When one lobby has every seat taken, a player connecting to a second lobby's URL should still be let in
 //  - When every player in one lobby readies up, the second lobby's ready count should still be 0
 //  - When the host of one lobby changes its team size, the second lobby's team size should be unchanged

 // Two lobbies count their seats and teams separately in the database (AC 4)
 //  - With 6 members already in one lobby, the store should still seat a player in a second lobby
 //  - With Team 1 full in one lobby, a player in a second lobby should still be able to join Team 1 in a separate lobby.

 // A closed lobby's code stops resolving and can be drawn again (AC 5)
 //  - Connecting to the URL of a lobby whose last member left and the grace period has ended should be refused as unknown-lobby
 //  - When the code generator returns the code a closed lobby used to hold, hosting should answer with that code

 // The host is handed to the longest-present member (AC 6)
 //  - When the host leaves a lobby of three, whichever of the two left took their seat earliest should become host
 

 // A host who never connects loses the lobby (AC 7)
 //  - When the host of a newly hosted lobby never opens a socket, that lobby's URL should stop resolving once the disconnect grace has passed

 // An unknown code and a full lobby are both refused (AC 8)
 //  - A socket connecting to the URL of a code no lobby holds should be refused as unknown-lobby
 //  - A socket connecting to a lobby whose every seat is taken should be refused as lobby-full
 //  - A member of a full lobby reconnecting to that same lobby's URL should be let back in

 // A player belongs to one lobby at a time (AC 9)
 //  - When a player connects to a second lobby's URL, the first lobby's state should no longer list them
 //  - A POST /lobby from a player already in a lobby should be refused as already-in-lobby
 //  - After that refused POST /lobby, the lobby the player is in should still list them

 // A lobby whose match has started refuses as started (AC 10)
 //  - A socket connecting to the URL of a lobby whose match has started should be refused as match-started, not as unknown-lobby
 //  - When the match's end time has passed but 5 minutes have not, connecting should still be refused as match-started
 //  - Once 5 minutes have passed after the match is due to end, that lobby's URL should stop resolving

 // A lobby counting down takes no more players (AC 11)
 //  - A socket connecting while a lobby counts down should be refused as match-started
 //  - A socket refused during the countdown should not stop that countdown from starting its match
 //  - When the request to GameService fails, the lobby should take connections again

 // Each lobby has its own socket URL (AC 12)
 //  - A lobby:state sent in one lobby should not reach a socket connected to another lobby's URL
 //  - A lobby:ready-for-match should carry the code of the lobby that sent it
 //  - A socket connecting to a URL that is not four uppercase characters of the code alphabet should be turned away
