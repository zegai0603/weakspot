# Weakspot

A free practice tool for students preparing for tech internships. You do a paper in the browser, Claude marks it, and every mistake goes into a ranked list of your weak spots. The next paper is built from the top of that list.

![The weak spots page, with the top one highlighted as the next thing to practise](docs/weak-spots.jpg)

Both screenshots use the sample data in this repo, not my real list.

## Why I built this

I am a student preparing for tech internships too. I was practising a lot, but I kept making the same mistakes without noticing. So together with Claude, I built something that keeps track of what I get wrong and keeps testing me on it.

It helped me see what I should work on next, so I am sharing it for other students to use. It works for coding questions, and for written ones like probability or explaining your time complexity.

## How it works

1. **Do a paper.** Your code runs against example tests and hidden tests. Written questions are just a text box.
2. **Claude marks it.** It fixes your own code with as few changes as possible, so you can see exactly which line was wrong.
3. **The mistake goes into the list.** Each weak spot is open, improving or fixed. It only counts as fixed after you get it right twice in a row on new questions.
4. **Practise the top one.** "Copy drill prompt" copies a prompt for Claude, which then writes new questions for that weak spot.

![A correction, with the one changed line highlighted and the weak spots it went into on the right](docs/correction.jpg)

## How to run

You need Python 3 and a browser. There is nothing else to install.

```sh
git clone https://github.com/zegai0603/weakspot.git
cd weakspot
python3 assessment/server.py
```

Then open <http://127.0.0.1:8765>. There are 2 short sample papers, 1 correction and a sample list to try it with.

On Windows, type `py` instead of `python3`.

To use another port: `ASSESSMENT_PORT=9000 python3 assessment/server.py`. In PowerShell: `$env:ASSESSMENT_PORT=9000; py assessment/server.py`

## Use it for your own prep

The app does not call any AI by itself. Running the tests is free, but for marking and new papers you need Claude Code or another coding assistant.

1. Try a sample paper first, so you know how it feels.
2. Open this folder in Claude Code. `CLAUDE.md` tells it how to mark, how to update the list and how to write the next paper.
3. Delete the sample rows in `WEAK_SPOTS.md`, then ask for your first paper. Say what you are preparing for, for example: "I have a 70 minute online assessment for a backend internship in 2 weeks. Write me a first paper."
4. Do the paper, submit it, then paste in the prompt from "Copy grading prompt".
5. Go back to the weak spots page and practise the top one. Then repeat :)

If you push your copy to a public repo, your weak spots and the hidden tests go with it. Keep it private if you do not want that.

## Adding papers

There are only 2 sample papers now. If you wrote a good one, open a pull request so that other students can use it too. The format is in `assessment/TEMPLATE.md`.

Please write your own questions. Do not copy them from a real online assessment, since most companies ask you not to share those.

## Running the tests

```sh
python3 -m unittest discover -s assessment -p 'test_*.py'
node assessment/test_timer.cjs
```

## Where things are

| File | What it does |
| --- | --- |
| `WEAK_SPOTS.md` | The ranked list. The app reads it on every load and never changes it |
| `CLAUDE.md` | How Claude marks papers and writes new ones |
| `assessment/server.py` | The server and the test runner, standard library only |
| `assessment/papers/` | The papers, one JSON file each |
| `assessment/private/` | The hidden tests |
| `assessment/corrections/` | What went wrong in each paper, and the fixed answers |
| `assessment/static/`, `home.html`, `index.html` | The pages, in plain HTML, CSS and JavaScript |
| `assessment/TEMPLATE.md` | The paper format |

Your own attempts are saved in `submissions/`, `responses/` and `reviews/` inside `assessment/`. Git ignores all 3.

## Problems found on the way

- **The early papers were too easy.** I felt ready when I was not. Papers now have to be at least as hard as the real thing.
- **Redoing a question I got wrong only taught me that one question.** The next paper now has to test the same weak spot with a new question.

## Limits

- It is not a sandbox - Your code runs directly on your computer. There are time and output limits, but only run code you trust.
- Claude can mark something wrongly - The test results do not depend on it, but the tests are only as good as whoever wrote them.
- The ranking is a judgement - Claude decides the order while marking. There is no formula behind it.
- One person, one computer - There are no accounts, and it only listens on `127.0.0.1`.
- Hidden tests are only hidden in the app - They are normal files on your computer, so you can open them if you want to cheat yourself.
- Fewer limits on Windows - Code that runs too long is still stopped, but there is no limit on how much it can write to disk.

## Personal Note

The ranked list is my favourite part. Most of mine is still open, which is a bit painful to look at :( but at least now I know what to work on.

On working with AI: Claude wrote most of the code. My part was using it for my own practice, and changing the rules when it was not helping me learn.

The code editor is [CodeMirror](https://codemirror.net). Its licences are in `assessment/THIRD_PARTY_LICENSES.txt`.

This project is under the [MIT licence](LICENSE).
