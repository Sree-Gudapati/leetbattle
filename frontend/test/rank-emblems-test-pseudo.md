# Rank emblems (frontend)

(No test reaches a backend service: the auth context, the router and the queue socket are mocked, and the rank-update timeline is tested as a pure function of time.)

Diamond is now the top league, above Platinum (AuthService's league table changed to match). The emblems stand in for the league names; the post-match rank update ("Road") plays after a ladder match's result.

## The league table (`app/_shared/leagues.ts`)
- A rating of 1000 should be Platinum I
- A rating of 1999 should have Diamond next, at 2000
- A rating of 2000 should be Diamond, with no next league
- A rating of 742 should be Gold II, starting at 700
- Gold II should be league number 7 of 0 to 12
- An unknown league name should count as Bronze I (number 0)

## The emblem (`app/_shared/rank-emblem.tsx`)
- The emblem for Gold II should be an image named "Gold II"
- Each tier should draw its own mark: Bronze `>`, Silver `>_`, Gold `</>`, Platinum `{ }`, Diamond `λ`
- Gold II should draw 2 division chevrons
- Diamond should draw no division chevrons
- Platinum should have wings
- Gold should have no wings
- Diamond should have a crown
- Platinum should have no crown
- An unknown league should draw Bronze I's mark
- The emblem should be as wide as its size

## The Ladder's rank (`app/ladder/page.tsx`)
- The Rank region should show the player's emblem, named after their league (Gold II at 742)
- The Rank region should show the player's rating
- The progress bar should be 42% of the way from 700 to 800 at 742
- The bar's left end should show 700 and the right end 800
- A player with no rating yet should get Bronze I
- The Ladder's emblem should stay still: no tilt or light (the profile's still moves)
- The Rank region should no longer be a box: no "RANK" label

## The profile
- The player card should show the league emblem, named after the league (replaces the league name as text on the card)
- The league row's ends keep reading "Gold I 600" and "Gold II 700" (the names stay for screen readers, beside the emblems)
- A Diamond player (nextLeague null) should see "Top league" at the right end (was Platinum)
- A Diamond player's bar should be full (was Platinum)
- The demo league table should have nothing above Diamond (was Platinum)

## Finding this match's rating change (`app/game/components/rank-update.tsx`)
- With an entry for this game in recentMatches (change 24, ratingAfter 712), the change should be before 688, after 712
- With no entry for this game, there should be no change to show

## The rank-update timeline (`rankFrame(t, before, after)`)
- At the start, the rating shown should be the rating before (688)
- At the end, the rating shown should be the rating after (712)
- At the end, the change shown should be +24
- The change should count up: partway through counting (724 to 742) it should be above 0
- ...and below the whole change (18)
- On a rank up, the rating should stop at the league line (700) while the view moves along the road
- On a rank up, the view should start on the old league (Gold I)
- On a rank up, the view should end on the new league (Gold II)
- A rank up should say "RANK UP"
- A rank down (708 to 692) should say "RANK DOWN"
- A change inside one league should have no tag
- In Diamond, the bar should end full

## The rank-update screen
- It should say VICTORY after a win
- It should say DEFEAT after a loss
- (No DRAW: since draws were removed (#214), a game with no winner is a no contest and isn't rated, so it has no rank update)
- Continue should call onContinue
- With reduced motion it should show the final rating straight away

## After a ladder match (`app/game/components/result-screen.tsx`)
- Given onLadderDone, the result should call it after the 8 seconds instead of opening the Ladder
- Given onLadderDone, the result should not open the Ladder itself
