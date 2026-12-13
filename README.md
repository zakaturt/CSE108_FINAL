# Chess Site

CSE 108 is a web development class. Chess Site is a LeetCode-style practice site for that class: you sign up, open a list of problems, solve them in the browser, and add problems of your own.

A problem focuses on one language: HTML, CSS, or JavaScript. The other two are saved with the problem and applied automatically when you press Run or Test. They are not shown in the editor, and the server does not execute them. The browser still draws the page, using the hidden parts plus what you typed. “Say hello” is an HTML problem: add an `h1` that says Hello. Its CSS and JavaScript are applied for you. Anyone who is signed in can add more problems from the Add a problem button. Those show up under Uploaded by users and stay in the database for everyone on that site. Problems under Official come from the `backend/official/` folder in this repository.

## What you can do

* Create an account and sign in. Passwords are hashed with PBKDF2 and a random salt. The plain password is never stored.
* After login, see every problem that has been added.
* Open a problem and edit only its language, then press Run to preview the page. The other two languages are applied automatically.
* Press Test to check the page against the tests the problem author wrote. A test reads the text of one CSS selector and compares it to the expected text.
* Add a problem with a title, a description, a mostly finished starting page, and tests for the part the student must add. Your edits on a problem are saved as a draft for your account.

Run and Test happen in the browser, in a sandboxed frame. The server does not execute the code. That is enough to practice and see pass or fail. It is not a locked-down grader: the tests are visible, and code that never finishes can only be stopped with a short timeout. A real LeetCode-style judge, which runs hidden tests on a server inside an isolated container, is a much larger project.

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

## Add an official problem

Official problems are folders in this repository. Adding one on the website does not make it official. Copy the sample, edit the copy, and push the folder to GitHub.

1. From this folder, copy the sample:

```
cp -R backend/official/say-hello backend/official/color-the-heading
```

The new folder name must be lowercase words separated by hyphens, like `color-the-heading`. That name is only the folder. The title students see goes in `problem.json`.

2. Edit the four files in the new folder:

| File | What to put in it |
|------|-------------------|
| `problem.json` | Title, description, which language the student edits, and at least one test |
| `index.html` | The starting HTML |
| `styles.css` | The starting CSS |
| `script.js` | The starting JavaScript |

`focus` in `problem.json` is `html`, `css`, or `js`. That is the only file the student edits. Finish the other two so the page already works except for the missing piece. A test looks at one CSS selector and compares its text to `expected`.

`problem.json` for an HTML problem looks like this:

```json
{
  "title": "Color the heading",
  "description": "The page already has an h1. In the HTML box, set its text to Welcome.",
  "focus": "html",
  "tests": [
    { "selector": "h1", "expected": "Welcome" }
  ]
}
```

3. Restart the server (`./run.sh`, or stop it with Control-C and start it again). The problem shows under Official. Its author is Examples.

4. Commit the new folder and push it to `main` so everyone else gets it:

```
git add backend/official/color-the-heading
git commit -m "Add color the heading"
git push
```

To change a problem, edit its folder and restart. To remove it, delete the folder, restart, and push that deletion. Problems added with the button on the site stay in the database and are not saved in `backend/official/`.

## Where to change things

| File | What it is |
|------|------------|
| `backend/app.py` | Users, problems, tests, drafts, and every `/api` route |
| `backend/official/` | One folder per official problem |
| `frontend/src/Auth.jsx` | Sign in and create account |
| `frontend/src/Home.jsx` | The problem list and the form for adding a problem |
| `frontend/src/ProblemPage.jsx` | One problem, the editors, Run, and Test |
| `frontend/src/api.js` | One function per API route |
| `frontend/src/Header.jsx` | The name in the top bar |

## Put it online

Localhost does not count as hosted. One straightforward host is [Render](https://render.com):

1. Push this folder to a Git repository and connect it as a Web Service.
2. Build command: `pip install -r backend/requirements.txt && cd frontend && npm install && npm run build`
3. Start command: `python backend/app.py`
4. Set environment variables `SECRET_KEY` (a long random string) and, if you add Postgres, `DATABASE_URL`.

The server reads `PORT` from the environment, which Render sets for you. On Render’s free plan the SQLite file can disappear when the service restarts, so accounts and problems may need to be created again.
