# The profile fits one screen with the rank emblems (US-10-T-11 follow-up)

(The profile is fixed to one screen on desktop; the emblems from US-10-T-11 made it scroll. Sizes are checked in `app/globals.css`, the way the motion-rule tests read it. No test reaches a backend service.)

- The card's emblem should carry the `lb-pc-card-emblem` class
- The card's emblem should size with the window's height (a `vh` size in globals.css)
- The card's emblem should sit in the middle of the card (`margin-inline: auto`)
- The league row's emblem should carry the `lb-pc-league-emblem` class
- The league row's emblem should size with the window's height (a `vh` size in globals.css)
- The emblems at the bar's ends should be 30px
- On a short window (about 700px) the page's top and bottom space should shrink: it is worked out from the window's height, so tall windows keep their space
- On a short window the avatar should shrink with the window's height
