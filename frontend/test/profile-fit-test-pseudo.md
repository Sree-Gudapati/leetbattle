# The profile fits one screen with the rank emblems (US-10-T-11 follow-up)

(The profile is fixed to one screen on desktop; the emblems from US-10-T-11 made it scroll. Sizes are checked in `app/globals.css`, the way the motion-rule tests read it. No test reaches a backend service.)

- The card's emblem should carry the `lb-pc-card-emblem` class
- The card's emblem should size with the window's height (a `vh` size in globals.css)
- The card's emblem should sit in the middle of the card (`margin-inline: auto`)
- The league row's emblem should carry the `lb-pc-league-emblem` class
- The league row's emblem should size with the window's height (a `vh` size in globals.css)
- The emblems at the bar's ends should be 36px (30px hid the division chevrons)
- An emblem under 64px should draw bold chevrons (compact), so its division still reads
- An emblem of 64px or more should draw the normal chevrons
- The next league's emblem at the bar's end should be at 80% (55% made it hard to see)
- On a short window (about 700px) the page's top and bottom space should shrink: it is worked out from the window's height, so tall windows keep their space
- On a short window the avatar should shrink with the window's height

## The Ladder fits one screen too, even while queued
- The Ladder's emblem should carry the `lb-lad-emblem` class
- The Ladder's emblem should size with the window's height (a `vh` size in globals.css)
- The Ladder's emblem should be able to grow to 240px, so it fills its space
- The Ladder's emblem should be cropped close to its own parts (a tight viewBox), so Bronze to Gold don't leave room for wings they don't have
- An emblem with wings (Platinum, Diamond) should keep the full width
- The rank area's gaps should be 12px, so queuing still fits a short window
- The Ladder's rating and the numbers at its bar's ends should be in the main font (the mono font's 0 has a dot)
- The rank update's rating should be in the main font, with its natural digit spacing (even-width digits leave gaps around a 1)
- The emblems at the Ladder bar's ends should be 36px
- The next league's emblem at the Ladder bar's end should be at 80%
- The Ladder's top and bottom space should shrink on short windows (the `lb-lad-main` class, sized from the window's height)
- The space between the Ladder's sections should shrink on short windows too

## Landing: the two cursors blink together
- The tagline's cursor should start blinking a whole number of blinks after the wordmark's cursor, with the same blink length, so the two blink in step

## Landing: the tagline and the demo's scoreboard use the main font
- The tagline should be in the app's main font, not the mono font
- The demo's scoreboard (team labels, scores, clock) should be in the app's main font, not the mono font
- Both scores should sit on lines of the same height, so "TEAM 2" lines up with "TEAM 1"

## Numbers follow the main font everywhere (not the mono font, whose 0 has a dot)
- Lobby room: the team size buttons, the team size, the start countdown and the seat counts
- Game: the ban and pick clocks
- Result screen: the question numbers (Q1, Q2…)
- Ladder: the team size tile and its menu, the giant team size in the background, and the IN QUEUE count
- Still mono on purpose: code (the editor, its output, code samples) and codes people type (the lobby code, the invite link), where the dotted 0 tells it apart from O
