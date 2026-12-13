# CSE 108 LEET

A practice site for CSE 108. Sign in, pick a problem, and fix the part it asks for.

There are two pages:

- **Official** holds problems from folders in `backend/official/`.
- **Public** holds problems people add with **Add a problem**. Thumbs up is +1 and thumbs down is −1. A problem moves to **Popular** when that total is at least 20% of registered users.

A problem is either a web page or a Python function.

- A page problem asks for HTML, CSS, or JavaScript. You edit only that one. The other two are saved with the problem and applied when you press Run or Test. The browser draws the page. The server does not run HTML, CSS, or JavaScript.
- A Python problem is a function that is already written and wrong. Test runs it on the server and checks the return value.

**Say hello** is the sample page problem: add an `h1` that says Hello. **Fix the total** is the sample Python problem: `total(prices)` should add the list.

Passwords are stored as a PBKDF2 hash with a random salt. The plain password is not saved.

## Run it

Install [Python 3](https://www.python.org/downloads/) and [Node.js](https://nodejs.org/) once. Then start the site from this folder:

- **Mac:** double-click `run.command`. If that opens as text, run `chmod +x run.command run.sh` once in Terminal, then double-click it again. Or run `./run.sh`.
- **Windows:** double-click `run.bat`.

Open http://localhost:5050 and create an account. The site uses port 5050 because macOS AirPlay often uses 5000.

The first run installs packages and builds the pages. Later runs keep the database. Accounts stay on that computer. They are not part of the Git push.

## Add an official problem

Adding a problem on the website does not make it official. Official problems are folders. Copy a sample, edit the copy, restart the server, then commit and push.

The folder name is lowercase words with hyphens, like `color-the-heading`. The title students see goes in `problem.json`.

### Page problem

```
cp -R backend/official/say-hello backend/official/color-the-heading
```

| File | What to put in it |
|------|-------------------|
| `problem.json` | Title, description, difficulty, which language the student edits, and at least one test |
| `index.html` | Starting HTML |
| `styles.css` | Starting CSS |
| `script.js` | Starting JavaScript |

`focus` is `html`, `css`, or `js`. That is the only file the student edits. A test checks the text of one CSS selector.

```json
{
  "title": "Color the heading",
  "description": "The page already has an h1. Set its text to Welcome.",
  "focus": "html",
  "difficulty": "easy",
  "tests": [
    { "selector": "h1", "expected": "Welcome" }
  ]
}
```

### Python problem

Copy `backend/official/fix-the-total` instead. Put the broken function in `function.py`. You do not need HTML, CSS, or JavaScript files.

`focus` is `python`. `function` is the function name. `args` is the list of values passed in, so `total([2, 5, 3])` is `"args": [[2, 5, 3]]`. `expected` is the return value.

```json
{
  "title": "Fix the total",
  "description": "total(prices) should add every number in the list. The function is wrong. Fix it.",
  "focus": "python",
  "difficulty": "medium",
  "function": "total",
  "tests": [
    { "args": [[2, 5, 3]], "expected": 10 }
  ]
}
```

`difficulty` is `easy`, `medium`, or `hard`. Leave it out and the problem is easy.

Restart the server (`./run.sh`, or Control-C and start it again). The new folder shows on Official.

```
git add backend/official/color-the-heading
git commit -m "Add color the heading"
git push
```

To change a problem, edit its folder and restart. To remove it, delete the folder, restart, and push that deletion. Problems added with the button stay in the database. They are not saved in `backend/official/`.

## Where to change things

| File | What it is |
|------|------------|
| `backend/app.py` | Accounts, problems, votes, and the `/api` routes |
| `backend/official/` | One folder per official problem |
| `frontend/src/pages/SignIn.jsx` | Sign in and create account |
| `frontend/src/pages/Official.jsx` | Official problems |
| `frontend/src/pages/Public.jsx` | Public problems and Add a problem |
| `frontend/src/pages/Problem.jsx` | One open problem, with Run and Test |
| `frontend/src/components/Header.jsx` | Official, Public, your name, and Sign out |
| `frontend/src/components/ProblemList.jsx` | The problem table |
| `frontend/src/api.js` | The calls to the server |

## Put it online

Localhost does not count as hosted. [Render](https://render.com) is one way to put it online:

1. Push this folder to GitHub and connect it as a Web Service.
2. Build command: `pip install -r backend/requirements.txt && cd frontend && npm install && npm run build`
3. Start command: `python backend/app.py`
4. Set `SECRET_KEY` to a long random string.

Render sets `PORT` for you. On the free plan the database file can disappear when the service restarts, so accounts and public problems may need to be created again. Official problems come back from the folders.
