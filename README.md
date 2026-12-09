# Chess Site

A starting point taken from the Lab 8 stack (Flask, SQLite, React) with the course-enrollment features removed. What is left is signup, login, and one sample list you can replace.

## What already works

* A Flask server and a React front end, served together at one address
* A SQLite database (swap the URL later if you host with Postgres)
* Signup and login. Passwords are hashed with PBKDF2 and a random salt. The plain password is never stored.
* A signed-in user can add and delete their own rows. Other users cannot see those rows.

## Run it

From this folder, in Terminal:

```
chmod +x run.sh
./run.sh
```

Then open http://localhost:5050 and create an account. Port 5000 is often taken by macOS AirPlay, so this uses 5050.

The first run installs Python and Node packages and builds the front end. Later runs keep the database.

For a second terminal with hot reload, after the first `./run.sh` has created `backend/.venv`:

```
FLASK_DEBUG=1 backend/.venv/bin/python backend/app.py
```

```
cd frontend && npm run dev
```

The Vite server is http://localhost:5173 and forwards `/api` to Flask.

## Where to change things

| File | What it is |
|------|------------|
| `backend/app.py` | Users, the sample `Entry` table, and every `/api` route |
| `frontend/src/Auth.jsx` | Sign in and create account |
| `frontend/src/Home.jsx` | The page after login. Start your feature here |
| `frontend/src/api.js` | One function per API route |
| `frontend/src/Header.jsx` | The name in the top bar |

To point this at your own idea, add models next to `User`, add routes the same way `/api/entries` is written, then add a matching function in `api.js` and a page under `frontend/src`. You can delete `Entry` once your own tables exist.

## Put it online

Localhost does not count as hosted. One straightforward host is [Render](https://render.com):

1. Push this folder to a Git repository and connect it as a Web Service.
2. Build command: `pip install -r backend/requirements.txt && cd frontend && npm install && npm run build`
3. Start command: `python backend/app.py`
4. Set environment variables `SECRET_KEY` (a long random string) and, if you add Postgres, `DATABASE_URL`.

The server reads `PORT` from the environment, which Render sets for you.

## Requirements this base covers

* Database, server, and front end are all present.
* Signup and login store salted password hashes.
* The app is still a skeleton. “Substantial” and “more in depth than Lab 8” means the feature you build on top of this, then a public URL.
