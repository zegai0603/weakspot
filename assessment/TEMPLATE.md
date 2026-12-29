# Paper format

One paper is one file, `assessment/papers/<id>.json`. New papers show up without restarting the server. `papers/sample-1.json` and `papers/sample-2.json` are full examples to copy from.

## The paper

| Field | What it holds |
|---|---|
| `id` | Lowercase letters, digits and hyphens. Must match the filename. End it with a number (`loops-3`) so evidence in `WEAK_SPOTS.md` can link to it |
| `title` | `<Set> · <Stage> <n> — <Topic>`, for example `Mine · Coding Drill 3 — Loops`. Stages are the `GROUPS` list in `server.py`; anything else goes under Other |
| `durationMinutes` | 1 to 600, or 0 for untimed. A timed paper submits itself at zero |
| `delivery` | `all`, or `interactive` for one question at a time |
| `instructions`, `scoring` | Plain text for the start screen |
| `problems` | The questions, in order |

## Every question

- `id`: unique in the paper.
- `kind`: `code` or `written`.
- `title`: the name in the question tabs.
- `body`: HTML. Allowed tags are `p br strong em code pre ul ol li h2 h3 table thead tbody tr td th sup sub`. Any other tag is removed and only its text is kept.
- `meta` (optional): a line such as `Question 1 · 50 points · expected 15 min`.
- `points` (optional): its weight in the test score.

Put the constraints, the edge cases and any rule about ties or rounding in the body. Show examples as **Sample input** and **Sample output** near the top, written as normal Python calls.

## Coding questions

- `function`: the function to call.
- `argCount`: how many arguments it takes.
- `starter`: the signature and `pass`. Common imports are added above it in a new draft.
- `cases`: at least two examples, each `{"args": [...], "expected": ...}`.
- `tupleArgs` (optional): positions of arguments whose inner lists should become tuples.
- `allowMutation` (optional): `true` if the function may change its input. By default that fails the test.
- `timeLimitSeconds` (optional): 3 to 30 for the whole set of tests, 5 by default.

Results are compared exactly, as JSON. If a question returns decimals, give a rounding rule.

For a class, replace `function` with `className` and `methods` (the methods a test may call), and set `argCount` to 2. Each test is `{"args": [constructor_args, [[method, args], ...]], "expected": [one result per call]}`.

## Hidden tests

Every coding question needs at least 10 in `assessment/private/<id>.json`, keyed by question ID, in the same form as `cases` plus a `name`:

```json
{"q1": [{"name": "empty list", "args": [[], 0], "expected": 0}]}
```

Before you submit, "Run all tests" only shows pass or fail. After that the results show the inputs too. These are just files on your computer, so if you push your copy of this repo, you push the hidden tests with it.

## Check a paper

```sh
python3 -c 'import sys; sys.path.insert(0,"assessment"); from server import validate_assessment; validate_assessment("your-paper-id")'
```

This only checks the structure. It cannot tell if an expected result is wrong.

Then open `http://127.0.0.1:8765/?paper=your-paper-id`.

## One question at a time

With `"delivery": "interactive"`, publish only the first question. **Send response** saves the answer to `assessment/responses/<attempt-id>-<question-index>.json` and locks it. Read it, then append the next question to the same paper file. The page picks it up within five seconds. Do not add the later questions early, because the browser can read the whole file.

## Links

- `/`: weak spots
- `/?view=papers`: all papers
- `/?paper=<id>`: one paper. **Start again** clears this browser's attempt, and so does adding `&fresh=1`. Submitted attempts stay saved
- `/?corrections=<id>`: every submitted attempt at one paper, with your answers, the score and the corrections

## Changing the app

It is plain HTML, CSS and JavaScript, with a server that only uses the Python standard library. To rename it, change `APP_NAME` in `server.py`. The colours are at the top of `static/style.css`. Only the code editor needs a build: after changing `editor.js`, run `npm ci --prefix assessment` and `npm run build --prefix assessment`.
