# GameService warns when INTERNAL_API_KEY is missing (US-7 follow-up, from the PR #201 review)

(No service is started and nothing is sent: the startup check is called on its own.)

## The startup warning
- When INTERNAL_API_KEY isn't set, GameService should print a warning at startup
- When INTERNAL_API_KEY is set to an empty string, GameService should print a warning
- When INTERNAL_API_KEY is only spaces, GameService should print a warning
- The warning should name INTERNAL_API_KEY
- The warning should say ratings won't be updated
- The warning should say to set the same value for AuthService
- When INTERNAL_API_KEY is set, GameService should print no warning

## The setup files
- .env.example should list INTERNAL_API_KEY
- .env.example should say to use the same long random value for AuthService and GameService
  (one check per word: "same", "random", "AuthService" and "GameService")
- .env.example should leave INTERNAL_API_KEY empty, so the startup warning shows until a real key is set (PR #210 review: a filled-in placeholder silenced the warning and could end up deployed)
- The setup docs (service/README.md) should mention INTERNAL_API_KEY
- The setup docs should not append the key to .env with `>>` (PR #210 review: that wrote a second INTERNAL_API_KEY line under the one copied from .env.example)
