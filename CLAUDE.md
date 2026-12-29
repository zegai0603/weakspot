# How to work in this repo

This is a practice tool. The app runs the papers and shows the results. You do the marking and write the papers. The app never calls an AI by itself.

1. The user does a paper in the browser and submits it.
2. You mark it and write the smallest correction.
3. You update the ranked table in `WEAK_SPOTS.md`.
4. You build the next paper from the top of that table, with new questions.

Read `assessment/TEMPLATE.md` before you create or change a paper.

## Marking a paper

"Grade my attempt" means the latest file in `assessment/submissions/`, or the one the user names. It has the full paper, the code, the written answers, the notes and the time used. If the user opened the test results, they are in `assessment/reviews/<attempt-id>.json`.

- Give the score first. Then go through every question: the right answer, the user's answer, and why they are different.
- Work out each answer yourself before you compare. A different approach is fine if it is correct.
- Say what kind of miss it was: modelling, concept, arithmetic, code, cost, communication or time.
- If the question itself is wrong or unclear, leave it out of the score and say so.
- The tests only check if the code is correct. Do not turn the pass rate into the full mark.

## Writing the correction

Write `assessment/corrections/<attempt-id>.json` in the same turn, with one entry for each question that went wrong. The attempt id is the file name of the submission, so a retake never overwrites the corrections from an earlier attempt. If there is no submission, use the paper id.

```json
{"q1": {"wrong": "- one plain line per mistake", "fix": "..."}}
```

- For code, `fix` is the user's own code with as few changes as possible. End every changed line with `# FIX: why`. The app highlights those lines.
- Run the fix against every example and hidden test with `server.execute_code` before you save it.
- For a written answer, `fix` is the full working in the user's own layout, with the numbers checked.
- If part of the answer was right, say so. It helps to show where the mistake starts.

## Updating the weak spots

Edit `WEAK_SPOTS.md` in the same turn. The app reads it on every load, so keep the columns:

`| # | **Name**: detail | status | evidence | what a retest should cover |`

- Add to an existing row before you create a new one. Start each piece of evidence with the paper ID, then the question and what happened. Separate them with `; `. The app uses the ID to link to the correction.
- Status is `open`, `improving` (right at least once since it was corrected) or `fixed` (right twice in a row on new questions). If the mistake comes back, move it back.
- Rank by how often it comes back times how much it costs. Renumber the rows when the order changes.
- Update the `Last updated:` line.

## Writing the first paper

If `WEAK_SPOTS.md` has no rows of the user's own yet, ask what they are preparing for (role, format, time limit) if they have not said. Then write one mixed paper that covers the usual topics for it, following the rules below. The mistakes in that paper become the first rows.

## Building the next paper

"Drill me on Coding #2" means that row. If no row is named, start from the top one that is not fixed.

- Read the row, the corrections it points to, and what the retest should cover.
- Write new questions that need the same skill in a different setting. Changing the numbers in an old question does not count.
- Make it at least as hard as the real thing the user is preparing for. An easy paper makes them feel ready when they are not.
- Do not name the skill in the title or instructions if that gives the method away.
- Every coding question needs at least 10 hidden tests in `assessment/private/<paper-id>.json`. Get the expected results from a separate slow solution and check them against a fast one. Include the edge cases, and an input near the size limit.
- Use a new paper ID. Never change a paper that has been attempted.
- Run `validate_assessment` (see `assessment/TEMPLATE.md`), then give the user the link. Let them press Start.

## While a paper is open

No hints, solutions or hidden tests until the user submits or asks to stop. If they ask for a hint, give it and note it down when you mark.

## Changing the code

Run both before you finish (on Windows, use `py` instead of `python3` here and in `assessment/TEMPLATE.md`):

```sh
python3 -m unittest discover -s assessment -p 'test_*.py'
node assessment/test_timer.cjs
```
