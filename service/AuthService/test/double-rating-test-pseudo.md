# The same match is never rated twice (US-7 follow-up, from the PR #201 review)

(Runs against AuthService with its test database; GameService isn't started.
Reports are sent the way GameService sends them, with the internal key.)

## A report that lists a player twice
- A report listing the same userId twice should return 400
- That report should change no player's rating

## Reporting a gameId that was already rated
- A second report for the same gameId should return 200 (a retry isn't an error)
- The second report should list no players as changed
- After the second report, the winner's rating should be what the first report left
- After the second report, the winner should have 1 win, not 2
- After the second report, the winner's last-10 chart should have 1 point for that match
- Two reports for the same gameId sent at the same moment should rate the match once
- The same players in a different game (a new gameId) should still be rated
- The database should refuse a second match_history row for the same player and game
