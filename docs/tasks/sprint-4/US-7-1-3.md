---
id: US-7-T-3
story: US-7
sprint: 4
assignee: Profese
estimate_hours: 3
---

# Ladder matchmaking queues

## Description
Serves US-7. Players can now invite teammates as a "party" in the Ladder tab. When doing this, a team of players is able to join the same matches together as teammates.

## Specs
- QueueService needs to be updated so that multiple players can enter the queue as a group, and when that group is popped from the queue they are set to be teammates in the game
- On the UI side, there is a button to invite friends that has the exact shape of the leave button when queueing up, however this button should only show if the queue they're joining has a team size is 2 or 3
- When clicked, add a popup for an invite link that users can send to teammates. When the teammate clicks the link, they should see a prompt asking if they want to be added before adding them
- If a teammates is not signed in when they click the link, they must first sign in before they see the prompt. New users should also be able to see the prompt after they click to join and create an account
- The ladder queueing UI also needs to slightly modified so that the circles that represent other players joining a game while waiting in queue should show up by default, having a smooth animation when switching between team sizes
- When a player joins a part, a circle the previous showed a question mark should show that team member joining for all users on the team
- Since the Ladder redesign (US-10-T-10) the player rectangles are the "Your team" seats down the side of the page: they show by default and glide in, and an Open seat shows a party member by name once they join
- The invite button sits next to the YOUR TEAM label at the top of the player's team column, as a small rectangle (wider than it is tall) rather than the square shape of Leave, so it fits beside the label
- When one users clicks to join the queue the other users cannot click queue button
- Team members in a party cannot join team size queues that are smaller than their current size
- When a party finishes a ladder game, they get sent back to the Ladder screen. The result screen shows for a few seconds first, and a ladder game's result screen has no Play again button
- The party stays together through the match, so it comes back to the Ladder as the same party and can queue again
- When any player goes back to the Ladder, the Lobby or the home screen after a game, they can join another game straight away

## Requirements
- QueueService calls GameService directly and never calls LobbyService.
- Joining a queue, creating a party and accepting an invite all require a signed-in user. The user's identity comes from their auth token, not from the request body or the invite link.
- A party joins and leaves a queue as one unit. When it is taken out of the queue, every member is put on the same team, and the party is never split across two matches.
- A party can only join a queue whose team size is at least the party's size.
- A queue starts a match whenever the players waiting in it can make two full teams without splitting a party, whatever order they joined in (two solo players then two pairs make a 3v3). When there is more than one way, the players who joined first are picked first.
- A player whose match is being set up can't accept a party invite or join another queue until it is made, so nobody is ever in two matches at once.
- Only one party member can start queueing at a time. Once the party is in a queue, the other members can't press the queue button.
- The invite link must only add the player after they confirm the prompt. A player who isn't signed in is sent to sign in or create an account first, then sees the prompt.
- Every party member sees a teammate fill an Open seat in their "Your team" column when they join the party.
- The invite button sits next to the YOUR TEAM label, is a rectangle (not the square Leave button), and shows whenever 2v2 or 3v3 is the picked team size: by default, before PLAY is pressed, as well as while waiting. It never shows for 1v1.
- The team seats show by default and animate as in US-10-T-10.
- A party's team size is never smaller than the party: picking a smaller size keeps the smallest one the party fits in.
- `queue:matched` names each side (US-10-T-10) from the teams actually sent to GameService, since a party can make join order differ from team order.
- If GameService fails to create the match, the players and parties go back to the front of the queue in their original order and see an error.
- New service tests go in `service/QueueService/test/`. Frontend tests don't touch backend services.
- Use only the theme classes in docs/frontend/theming.md.
- A party member who leaves the Ladder because their match started stays in the party while they play, for up to 30 minutes after the match was made. If they come back to the Ladder in that time, they are back in the same party. A player who leaves the Ladder any other way leaves their party, as before.
- When a member of a queued party disconnects, they leave the party and the rest of the party is taken out of the queue (as in the sprint plan). The rest stay a party and can press PLAY again.
- When a party joins a queue, members who are not on the Ladder right now are taken out of the party first. A teammate who went somewhere else after the match never holds the rest of the party back, and is never put in a match they aren't there for.
- A ladder game's result screen sends the player to the Ladder 8 seconds after the result shows, and has no Play again button. Home stays. A lobby game's result screen is unchanged.
- Next.js keeps pages the player has left alive in the background (React `<Activity>`, from `cacheComponents`). Coming back to the Ladder after a match must show the queues as they are now, never the old match: the Join buttons work and the page doesn't open the finished game again. Coming back to the Lobby must not open the finished game again either.

## Acceptance criteria
1. A player who has picked the 2v2 or 3v3 team size sees a rectangular invite button next to the YOUR TEAM label, before pressing PLAY as well as while waiting.
2. A player who has picked the 1v1 queue does not see the invite button.
3. Clicking the invite button opens a popup with an invite link.
4. A signed-in player who opens the invite link sees a prompt asking if they want to join the party, and is only added after they confirm.
5. A player who is not signed in and opens the invite link is asked to sign in first, then sees the prompt.
6. A new user who opens the invite link can create an account, then sees the prompt.
7. When a player joins the party, an Open seat in the "Your team" column changes to show that player for every member of the party.
8. The team seats show by default on the Ladder page.
9. When one party member clicks to join a queue, the whole party is queued and the other members can't click the queue button.
10. A party of 2 in the 2v2 queue is put on the same team in the created game.
11. A party of 3 in the 3v3 queue is put on the same team in the created game.
12. A party of 2 in the 3v3 queue is put on the same team, with one more player from the queue filling the team.
13. A party of 3 can't join the 2v2 or 1v1 queue, and a party of 2 can't join the 1v1 queue.
14. A party is never split across two matches, even when many players join the same queue at once.
15. LobbyService is never called when a ladder match starts.
16. If GameService fails, the players and parties stay queued in their original order and see an error.
17. When a ladder game ends, the result screen has no Play again button and sends the player to the Ladder 8 seconds after the result shows.
18. When a lobby game ends, the result screen still offers Play again (to the lobby) and does not send the player anywhere on its own.
19. After a ladder match, party members who come back to the Ladder are still in the same party, and can queue together and be put on the same team again.
20. When a party joins a queue while a member hasn't come back to the Ladder, that member is taken out of the party and the rest queue without them.
21. A party member who hasn't come back to the Ladder 30 minutes after the match was made is taken out of the party.
22. A player who comes back to the Ladder after a match can join a queue straight away: the page doesn't show the old match and doesn't open the finished game.
23. A player who comes back to the Lobby after a match is not sent to the finished game again.
24. In the 3v3 queue, two solo players who join before two pairs are matched with them: one solo player and one pair on each team.
25. A player whose match is being set up can't accept a party invite or join another queue, and is only ever sent to one match.
26. When a member of a queued party disconnects, the rest of the party is taken out of the queue and stays a party.
