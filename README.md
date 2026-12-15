# CSE108 - Final - Co'de'Bugging

A co-op/comp game for learning functions of CSE 108 - on zakaturt.pythonanywhere.com. 

**Server:** Flask, Flask-SQLAlchemy and Flask-Admin.

**Client:** React with Vite.

**Host:** Flask also serves the built client, so the app uses one address (origin)
and the login cookie works without extra setup.

The app runs on PythonAnywhere, which has no WebSocket support and no timer
threads. The client asks the server for news every 1.5 s (polling) instead.

---

## What you need

- Python 3.10 or newer
- Node 18 or newer (to build the client)

## Run it

Use one of these scripts. Each script installs the packages, writes
`backend/.env`, builds the client, fills the database and starts the server.

| System | Command |
| --- | --- |
| Windows | double-click `run.bat` |
| macOS | double-click `run.command` |
| Linux or Git Bash | `./run.sh` |

Then open <http://localhost:5000> and make an account.

Manual steps:

```bash
python -m venv .venv
.venv/bin/pip install -r backend/requirements.txt   # Windows: .venv\Scripts\pip
cp backend/.env.example backend/.env                # then set SECRET_KEY
cd frontend && npm install && npm run build && cd ..
python backend/seed.py
python backend/app.py
```

For client work with hot reload, run `python backend/app.py` in one terminal and
`cd frontend && npm run dev` in another. Vite serves on port 5173 and sends
`/api` calls to Flask on port 5000.

## Play

1. Make an account, or sign in as `admin` / `***` (the seeder makes this
   account).
2. Create a room. Pick the number of bugs (1–10) and the seconds per bug
   (20–600). Pick co-op or comp mode.
3. Send the room code or the invite link to your friends. A room holds 8
   players.
4. Start the match. Fix the bug in the editor and press run to test your code.
   Tests run in your browser. The code never goes to the server.
5. Press submit when all tests pass. In co-op, the bug closes for the whole
   team at once.

The room also has two panels:

- **Feed:** the last 10 events of the match (joins, fixes, rating changes).
- **Chat:** one shared list. Type a line and press Enter. Each line can have up
  to 400 characters. The room keeps the 60 newest lines. One player can send one
  line per second.

The editor shows who wrote each part of the code with a colour per player. It
also shows where your teammates put their cursor.

---

## Two modes

| | Co-op | Comp |
| --- | --- | --- |
| Code | One buffer for the team | One private copy per player |
| Score | Shared count of fixed bugs | Your own count |
| Rating | Same change for all: +1 per fix, −1 per miss | Winner takes the stake from each other player |
| Win | The team fixes every round | You fix the most bugs. A tie moves no rating |

In comp mode, each player picks a stake in the waiting room (1–50, default 10).
The most picked stake wins. A tie goes to the host's pick.

## Two languages

The pool holds 24 bugs: 12 in JavaScript and 12 in Python. The round shows a
badge with its language. The editor, the tests and the Tab key follow it.

| | JavaScript | Python |
| --- | --- | --- |
| Runs | In the browser, at once | In the browser, through Pyodide (Python in WebAssembly) |
| First round | No download | Downloads about 10 MB once |
| Tab key | One tab | Four spaces |
| Names | `total`, `my$bug` | `total`, `count_words` (letters, numbers, `_`) |

Your code never runs on the server in either language. Python runs in a
worker. An endless loop is stopped after 8 seconds.

## Rating and tiers

- A new player starts at 0. Each fixed bug adds 1.
- A miss takes 1 away. A run of 3 bugs with 2 fixes gives +1. A run with no fix
  gives −3.
- A full run counts as a win and grows your win streak. A run with no fix counts
  as a loss.
- Fewer than 10 games shows a `?` next to your rating (provisional).
- Badges: `Solo Fix`, `Match Win`, `Clean Sweep`, `Team Fix`, `Clutch Save`
  (fixed with less than 10 s left) and `New Peak ELO`.

| Tier | Rating |
| --- | --- |
| Grand Debugger | 180+ |
| Patch Master | 150–179 |
| Bug Hunter | 120–149 |
| Stack Tracer | 90–119 |
| Syntax Novice | under 90 |

Your profile shows your last 15 matches and a rating graph.

---

## How it works without WebSockets

| Problem | What the app does |
| --- | --- |
| No WebSocket support | The client asks for the room with `GET /api/rooms/<code>` every 1500 ms. Each action is a plain `POST`. A hidden tab stops asking, and three failed polls in a row slow the poll to 5 s. |
| No timer threads | Each round has an end time in the room data. The next request closes the round when the clock has passed that time. |
| Several workers, no shared memory | The whole room is one JSON value in `active_rooms.state_json`. Each request loads it, changes it, saves it and returns it. |
| Cookies across sites | Flask serves the built client, so the login cookie uses the same origin. Flask-CORS is only for the local Vite server on port 5173. |

---

## Rooms and the editor

- A room code is six letters and numbers. The host picks `Public` (the room shows in
  the open list) or `Hidden` (it does not).
- The open list refreshes by itself every 4 seconds, and again when you return to the
  tab. A new room shows up without a page refresh. A running room carries a `running`
  tag. A running room that nobody touched for 15 minutes drops off the list.
- The browser tab title follows the page: `Lobby`, `Leaderboard`, the profile name. In
  a room it shows the state and the clock, for example `01:56 · Bug 1/3 · ABC123`, so
  a player in another tab still sees the countdown.
- A running room takes new players. Join with the code or the invite link, even in the
  middle of a bug. A late player in comp mode starts with the same buggy code.
- A finished room takes new players too. They see the result and can queue for the next
  run. They have no row in the result table, because they did not play that run.
- The eye button masks the code on screen and leaves the code out of the address bar.
  A hidden room starts masked.
- Any player can start a vote to remove another player. The row menu has `Start a
  vote`; the player who starts it counts as one yes, and a majority of the other
  players must say yes. A vote needs three players in the room, because the target
  cannot vote. A vote works during a run and on the result screen. A player removed
  on the result screen keeps their row there, because the row is match history.
- Only the host and an admin can remove a player at once. Their row menu also has
  `Remove now`. A removed player cannot join the room again.
- `Back to lobby` takes you out of the room. If the run is live, the button is
  `Forfeit` in comp (you lose the stake) or `Quit` in co-op (you take the room
  rating as it stands: +1 per bug fixed, -1 per bug missed). The last player out
  closes the room. A quitter can rejoin the room from the lobby. The quit rating is
  final for that match.
- In co-op, a player who is not in the room when a bug is fixed or missed gets no
  rating for the run. Only the host who is still in the room can start, force end,
  force continue or force rerun. If the host leaves, the next player becomes host.
- The editor suggests words in both languages. Two letters open a list of names from
  your own code, the function name in play and the language words. `Up` and `Down`
  move, `Tab` or `Enter` takes one, `Esc` closes the list.

---

## Project layout

```
backend/
  app.py            Flask app, admin pages, client file serving
  wsgi.py           entry point for PythonAnywhere (application = app)
  models.py         User, BugChallenge, Match, MatchParticipant, ActiveRoom
  auth_utils.py     password hashing, login tokens, login_required
  elo_utils.py      rating maths and tiers
  seed.py           24 bugs (12 JavaScript, 12 Python) and the admin account
  codebug.db        SQLite database (made on first run)
  routes/
    auth.py         /api/auth/*
    challenges.py   /api/challenges/*
    users.py        profiles and the leaderboard
    rooms.py        the room engine and the chat
  tests/
    integration_rooms.py   two-player test over HTTP
frontend/
  src/api.js              calls to the server
  src/auth.jsx            login state
  src/format.js           time and number text
  src/theme.js            dark theme
  src/components/         Navbar, EloBadge, EloSparkline, TierBadge
  src/pages/              Login, Register, Lobby, Arena, Profile,
                          Leaderboard, CreateBug, Review
  src/utils/              browser test runner, tab indent helper
  dist/                   built client (made by npm run build)
```

---

## API

Room calls need the login cookie. Each room call returns the full room state.

| Method and path | Body | What it does |
| --- | --- | --- |
| `POST /api/auth/register` | `{username, password}` | Makes the account and sets the cookie |
| `POST /api/auth/login` | `{username, password}` | Gives `401` on a bad password |
| `POST /api/auth/logout` | – | Clears the cookie |
| `GET /api/auth/me` | – | Your account, or `401` |
| `GET /api/challenges` | – | Approved bugs, plus your own |
| `GET /api/challenges/mine` | – | Your bugs and their review status |
| `GET /api/challenges/pending` | – | Admin only: bugs that wait for review |
| `GET /api/challenges/all` | – | Admin only: every bug with its status |
| `POST /api/challenges` | `{title, prompt, hint, language, fn_name, buggy_code, test_cases, difficulty}` | Adds a bug as `pending`. `language` is `js` or `py` |
| `POST /api/challenges/<id>/review` | `{status}` | Admin only: approve or reject a bug |
| `GET /api/users/<username>` | – | Profile and the last 15 matches |
| `GET /api/leaderboard` | – | Top 25 players |
| `GET /api/rooms` | – | Rooms you can join: waiting and running |
| `POST /api/rooms/<code>/leave` | – | Leaves the room. Settles a quit and closes an empty room |
| `POST /api/rooms` | `{rounds, round_seconds, mode, stake}` | Makes a room (`201`) |
| `POST /api/rooms/<code>/join` | – | Adds you to the room. Also runs on refresh. Works while the match runs |
| `GET /api/rooms/<code>` | – | The room. The client polls this every 1.5 s |
| `POST /api/rooms/<code>/stake` | `{stake}` | Comp only: picks a stake |
| `POST /api/rooms/<code>/start` | – | Host only: starts the match |
| `POST /api/rooms/<code>/code` | `{code, cursor}` | Saves the editor text |
| `POST /api/rooms/<code>/typing` | `{cursor}` | Shows your cursor to the team |
| `POST /api/rooms/<code>/progress` | `{passed, total}` | Sends your test count |
| `POST /api/rooms/<code>/submit` | `{passed, total}` | Submits the fix |
| `POST /api/rooms/<code>/chat` | `{message}` | Adds one chat line. `429` if you send twice in one second |
| `POST /api/rooms/<code>/force_end` | – | Host only: ends the bug now |
| `POST /api/rooms/<code>/ready` | `{force?}` | Says you are ready for the next bug |
| `POST /api/rooms/<code>/rematch` | `{force?}` | Starts a new match with new bugs |
| `GET /api/health` | – | `{"ok": true}` |

The room state has: `status` (`waiting`, `playing`, `between_rounds` or
`finished`), `players`, `shared_code`, `code_rev`, `code_by`, `team_passed`,
`team_total`, `round_solved`, `current_round_data`, `last_round_summary`,
`ready_for_next`, `team`, `podium`, `feed`, `chat`, `seconds_left` and
`server_time`. The client uses `server_time` to keep the countdown in step with
the server clock.

## Bug review

A bug from a player does not enter a match on its own. The server saves it with
`status = "pending"`. The room engine only draws bugs with
`status = "approved"`.

To review a bug:

1. Sign in as an admin.
2. Open `/admin` and click **Bug challenges**.
3. Filter the list to `pending`.
4. Tick the rows and use **With selected → Approve** or **Reject**.

The author sees the result on the **New bug** page. An approved bug can appear in
the next match.

An old database gets the `status` and `hint` columns on startup. Old bugs become
`approved`, so they stay playable.

## Configuration

Put these keys in `backend/.env`.

| Key | Default | Use |
| --- | --- | --- |
| `SECRET_KEY` | a weak test value | Signs the login cookies. Use 64 random hex characters. With `COOKIE_SECURE=1`, the app refuses to start on the test value |
| `COOKIE_SECURE` | `0` | Set to `1` on HTTPS so the cookie is secure |
| `DATABASE_URL` | `backend/codebug.db` | Use a MySQL link instead of SQLite |
| `CORS_ORIGINS` | `http://localhost:5173` | Origins for the local Vite server |
| `PORT` | `5000` | Local port |

To use MySQL, install the driver first: `pip install pymysql`. A `mysql://` link
becomes `mysql+pymysql://` by itself.

---

## Test it

Start the server, then run the two-player test:

```bash
pip install requests
python backend/tests/integration_rooms.py
```

The test uses the REST API only. It checks the shared editor, the typing
signal, the round close, the rating, the database rows, the rematch and the
round clock. It cleans up after itself.

## Deploy on PythonAnywhere

1. Clone the repo in a Bash console:

   ```bash
   git clone https://github.com/<you>/<repo>.git
   cd <repo>
   ```

2. Build the client. The free tier has no `npm`. Build `frontend/dist` on your
   own machine and commit it. Remove the `frontend/dist` line from `.gitignore`
   first:

   ```bash
   cd frontend && npm install && npm run build && cd ..
   git add frontend/dist && git commit -m "Add built client" && git push
   ```

   Paid accounts can run `npm` in the console.

3. Make the environment and install the packages:

   ```bash
   mkvirtualenv --python=/usr/bin/python3.10 compdebug
   pip install -r backend/requirements.txt
   ```

4. Make `backend/.env` with a secret key:

   ```bash
   python -c "import secrets; print(secrets.token_hex(32))"
   nano backend/.env
   ```

   ```ini
   SECRET_KEY=<the 64 hex characters>
   COOKIE_SECURE=1
   ```

5. Fill the database:

   ```bash
   python backend/seed.py
   ```

   The seed writes `backend/codebug.db` with a full path, so the working
   directory cannot lose it. You can run it again without duplicates.

6. Open **Web** → **Add a new web app** → **Manual configuration** → **Python 3.10**.

   - **Source code:** `/home/<user>/<repo>/backend`
   - **Working directory:** `/home/<user>/<repo>/backend`
   - **Virtualenv:** `/home/<user>/.virtualenvs/compdebug`

7. Edit the WSGI file:

   ```python
   import sys

   path = "/home/<user>/<repo>/backend"
   if path not in sys.path:
       sys.path.insert(0, path)

   from app import app as application   # noqa: E402
   ```

   `backend/wsgi.py` does the same thing.

8. Optional static file maps. These skip Python and load faster:
   - URL `/assets/` → `/home/<user>/<repo>/frontend/dist/assets`
   - URL `/` → `/home/<user>/<repo>/frontend/dist`

9. Reload the web app and open `https://<user>.pythonanywhere.com`.

Change the `admin` password before you open the site to other people.

---

## Known limits

- Polling costs one request per player each 1.5 s. Keep rooms small on the free
  tier.
- The whole room is one JSON value. This is fine for friends, not for thousands
  of rooms.
- An edit can take up to 1.5 s to reach a teammate. If two players type at the
  same time, the later text wins.
- A player who leaves can hold up the ready step. The host can force the next
  round. The round clock still ends each round.
- The browser test runner has no time limit. An endless loop in a submitted
  function freezes that tab. Refresh the page to start again.
