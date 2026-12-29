"""Local, single-user Python assessment. Run: python3 assessment/server.py."""
import json
import os
import re
from urllib.parse import urlparse, parse_qs
from pathlib import Path
import secrets
import signal
import subprocess
import sys
import tempfile
import threading
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

APP_NAME = 'Weakspot'  # the interface takes its name from here
ROOT = Path(__file__).resolve().parent
TOKEN = secrets.token_urlsafe(32)
PORT = int(os.environ.get('ASSESSMENT_PORT', '8765'))
ORIGIN = f'http://127.0.0.1:{PORT}'
PAPERS = ROOT / 'papers'
REVIEW_LOCK = threading.Lock()
PAGE = 'text/html; charset=utf-8'
STATIC = {'editor.js': 'text/javascript; charset=utf-8', 'app.js': 'text/javascript; charset=utf-8',
          'home.js': 'text/javascript; charset=utf-8', 'common.js': 'text/javascript; charset=utf-8',
          'style.css': 'text/css; charset=utf-8', 'mark.svg': 'image/svg+xml'}


def load_paper(paper_id):
    if not isinstance(paper_id, str) or not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,79}', paper_id):
        raise ValueError('Invalid assessment ID.')
    try:
        paper = json.loads((PAPERS / f'{paper_id}.json').read_text())
    except (OSError, ValueError) as error:
        raise ValueError('There is no paper with this ID, or its file is not valid JSON.') from error
    if paper.get('id') != paper_id or not isinstance(paper.get('title'), str):
        raise ValueError('Assessment ID and title are required.')
    duration = paper.get('durationMinutes')
    if type(duration) not in (int, float) or not 0 <= duration <= 600:
        raise ValueError('Duration must be 0 (untimed) to 600 minutes.')
    if paper.get('delivery') not in ('all', 'interactive'):
        raise ValueError('Delivery must be all or interactive.')
    for field in ('instructions', 'scoring'):
        if not isinstance(paper.get(field), str):
            raise ValueError(f'{field} must be text.')
    questions = paper.get('problems')
    if not isinstance(questions, list) or not 1 <= len(questions) <= 100:
        raise ValueError('An assessment needs 1–100 published questions.')
    ids = set()
    for question in questions:
        if not isinstance(question, dict) or question.get('kind') not in ('code', 'written'):
            raise ValueError('Question kind must be code or written.')
        for field in ('id', 'title', 'body'):
            if not isinstance(question.get(field), str) or not question[field]:
                raise ValueError(f'Question {field} is required.')
        if question['id'] in ids:
            raise ValueError('Question IDs must be unique.')
        ids.add(question['id'])
        if 'points' in question and (type(question['points']) not in (int, float) or not 0 < question['points'] <= 1000):
            raise ValueError('Question points must be positive and at most 1000.')
        if question['kind'] == 'code':
            entry = question.get('className') or question.get('function')
            if not isinstance(entry, str) or not entry.isidentifier():
                raise ValueError('Coding questions need a Python function or className.')
            if question.get('className') and (question.get('argCount') != 2 or not isinstance(question.get('methods'), list) or not question['methods'] or any(not isinstance(m, str) or not m.isidentifier() or m.startswith('_') for m in question['methods'])):
                raise ValueError('Class questions need argCount=2 and a list of public method names.')
            if type(question.get('timeLimitSeconds', 5)) is not int or not 3 <= question.get('timeLimitSeconds', 5) <= 30:
                raise ValueError('timeLimitSeconds must be an integer from 3 to 30.')
            if type(question.get('argCount')) is not int or not 0 <= question['argCount'] <= 20:
                raise ValueError('Coding questions need argCount (0–20).')
            if not isinstance(question.get('starter'), str) or not isinstance(question.get('cases'), list) or len(question['cases']) < 2:
                raise ValueError('Coding questions need starter code and at least two public cases.')
            if any(type(i) is not int or not 0 <= i < question['argCount'] for i in question.get('tupleArgs', [])):
                raise ValueError('tupleArgs indices must refer to positional arguments.')
            validate_cases(question, question['cases'])
    return paper


def validate_cases(problem, cases):
    for case in cases:
        if not isinstance(case, dict) or not isinstance(case.get('args'), list) or 'expected' not in case or len(case['args']) != problem['argCount']:
            raise ValueError('Each case needs args matching argCount and an expected value.')
        if problem.get('className'):
            constructor, operations = case['args']
            if not isinstance(constructor, list) or not isinstance(operations, list):
                raise ValueError('Class args must be [constructor_args, operations].')
            if any(not isinstance(op, list) or len(op) != 2 or op[0] not in problem['methods'] or not isinstance(op[1], list) for op in operations):
                raise ValueError('Operations must be [allowed_method, argument_list] pairs.')


# Display order. A paper title reads '<Set> · <one of these> <n> — <Topic>'.
GROUPS = ['Coding Paper', 'Coding Drill', 'Mixed Paper', 'Mixed Drill', 'Written Paper', 'Written Drill']


def catalog(submitted=frozenset()):
    """Papers grouped by stage (titles read '<Set> · <Stage> <n> — <Topic>'), naturally sorted, with short labels."""
    natural = lambda text: [int(part) if part.isdigit() else part for part in re.split(r'(\d+)', text)]
    items = []
    for path in PAPERS.glob('*.json'):
        paper = load_paper(path.stem)
        company, _, name = paper['title'].rpartition(' · ')
        group = next((g for g in GROUPS if name.startswith(g + ' ')), 'Other')
        items.append({'id': paper['id'], 'title': paper['title'], 'group': group, 'company': company or 'Other',
                      'track': group.split()[0], 'kind': group.split()[-1],
                      'label': name[len(group):].strip() if group != 'Other' else name, 'submitted': paper['id'] in submitted,
                      'corrections': (ROOT / 'corrections' / f"{paper['id']}.json").exists()})
    rank = {g: i for i, g in enumerate(GROUPS)}
    return sorted(items, key=lambda item: (rank.get(item['group'], len(GROUPS)), natural(item['label'])))


def validate_assessment(paper_id):
    paper = load_paper(paper_id)
    coding = [p for p in paper['problems'] if p['kind'] == 'code']
    if not coding:
        return paper
    private_path = ROOT / 'private' / f'{paper_id}.json'
    if not private_path.exists():
        raise ValueError('Configure a private test file before publishing coding questions.')
    suites = json.loads(private_path.read_text())
    for question in coding:
        cases = suites.get(question['id'], [])
        if not isinstance(cases, list) or len(cases) < 10:
            raise ValueError('Each coding question needs at least 10 verified private tests.')
        validate_cases(question, cases)
    return paper


# This runner is for the owner's code, not a security sandbox.
RUNNER = '''import json, resource, traceback, copy, time
resource.setrlimit(resource.RLIMIT_FSIZE, (262144, 262144))
resource.setrlimit(resource.RLIMIT_NOFILE, (64, 64))
with open("request.json") as f:
    request = json.load(f)
cpu_limit = max(1, request.get("timeLimitSeconds", 5) - 2)
resource.setrlimit(resource.RLIMIT_CPU, (cpu_limit, cpu_limit))
namespace = {"__name__": "__assessment__"}
try:
    exec(compile(request["code"], "solution.py", "exec"), namespace)
    entry = namespace[request.get("className") or request["function"]]
    for index, case in enumerate(request["cases"], 1):
        started = time.perf_counter()
        result = {"status": "ERROR"}
        try:
            args = copy.deepcopy(case["args"])
            for position in request.get("tupleArgs", []):
                args[position] = [tuple(item) for item in args[position]]
            before = copy.deepcopy(args)
            if request.get("className"):
                instance = entry(*args[0])
                actual = []
                for method, parameters in args[1]:
                    actual.append(copy.deepcopy(getattr(instance, method)(*parameters)))
            else:
                actual = entry(*args)
            normalized = json.loads(json.dumps(actual))
            passed = normalized == case["expected"] and (request.get("allowMutation", False) or args == before)
            result = {"status": "PASS" if passed else "FAIL", "actual": repr(actual)[:1200], "inputModified": args != before}
            print(f"Case {index}: {'PASS' if passed else 'FAIL'}", flush=True)
            print("  Expected:", repr(case["expected"])[:2000], flush=True)
            print("  Returned:", repr(actual)[:2000], flush=True)
            if args != before and not request.get("allowMutation", False):
                print("  Input was modified.", flush=True)
        except Exception:
            result = {"status": "ERROR"}
            print(f"Case {index}: ERROR", flush=True)
            result["error"] = traceback.format_exc()[-2000:]
            traceback.print_exc()
        result["elapsedMs"] = round((time.perf_counter() - started) * 1000, 2)
        with open("results.jsonl", "a") as results:
            results.write(json.dumps(result) + "\\n")
except Exception:
    traceback.print_exc()
'''


def run_code(payload):
    paper = load_paper(payload.get('paper'))
    index = payload.get('problem')
    if type(index) is not int or not 0 <= index < len(paper['problems']):
        raise ValueError('Unknown problem.')
    problem = paper['problems'][index]
    if problem['kind'] != 'code':
        raise ValueError('Written questions do not execute code.')
    code = payload.get('code')
    if not isinstance(code, str) or len(code) > 100_000:
        raise ValueError('Code must be text, at most 100,000 characters.')
    if payload.get('all'):  # every test runs, hidden ones report pass/fail only
        private_path = ROOT / 'private' / f"{paper['id']}.json"
        hidden = json.loads(private_path.read_text()).get(problem['id'], []) if private_path.exists() else []
        results = execute_code(problem, code, problem['cases'] + hidden)['results']
        public = len(problem['cases'])
        lines = [f"{'Example' if i <= public else 'Hidden test'} {i if i <= public else i - public}: {r['status']}"
                 for i, r in enumerate(results, 1)]
        passed = sum(r['status'] == 'PASS' for r in results)
        return {'output': f'{passed}/{len(results)} tests passed\n\n' + '\n'.join(lines)}
    cases = payload.get('cases', problem['cases'])
    if not isinstance(cases, list) or not 1 <= len(cases) <= 30:
        raise ValueError('Provide between 1 and 30 test cases.')
    validate_cases(problem, cases)
    return execute_code(problem, code, cases)


def execute_code(problem, code, cases):
    with tempfile.TemporaryDirectory(prefix='assessment-') as directory:
        path = Path(directory)
        (path / 'request.json').write_text(json.dumps({'code': code, 'function': problem.get('function'), 'className': problem.get('className'), 'timeLimitSeconds': problem.get('timeLimitSeconds', 5), 'cases': cases, 'tupleArgs': problem.get('tupleArgs', []), 'allowMutation': problem.get('allowMutation', False)}))
        (path / 'runner.py').write_text(RUNNER)
        with (path / 'output.txt').open('w+b') as output:
            process = subprocess.Popen([sys.executable, '-I', '-u', 'runner.py'], cwd=directory,
                                       stdin=subprocess.DEVNULL, stdout=output, stderr=output,
                                       start_new_session=True, env={'PATH': os.defpath})
            timed_out = False
            try:
                process.wait(timeout=problem.get('timeLimitSeconds', 5))
            except subprocess.TimeoutExpired:
                timed_out = True
            finally:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                process.wait()
            output.seek(0)
            result = output.read(65_537)
        text = result[:65_536].decode('utf-8', errors='replace')
        if len(result) > 65_536:
            text += '\n[Output truncated.]'
        if timed_out:
            text += f"\nExecution stopped: {problem.get('timeLimitSeconds', 5)}-second time limit exceeded."
        elif process.returncode:
            text += f'\nExecution stopped (exit {process.returncode}; possible resource limit).'
        result_path = path / 'results.jsonl'
        results = []
        if result_path.exists():
            for line in result_path.read_text().splitlines():
                try:
                    results.append(json.loads(line))
                except ValueError:
                    break
        for index, case in enumerate(cases):
            if index >= len(results):
                results.append({'status': 'ERROR', 'error': text[-2000:] or 'Execution stopped before this case completed.'})
            results[index].update({'name': case.get('name', f'Case {index+1}'),
                                   'input': repr(case['args'])[:1200],
                                   'expected': repr(case['expected'])[:1200],
                                   'hidden': case.get('hidden', False)})
        return {'output': text or 'No output.', 'results': results}



def valid_attempt_id(attempt_id):
    if not isinstance(attempt_id, str) or not re.fullmatch(r'[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}', attempt_id):
        raise ValueError('Invalid attempt identifier.')
    return attempt_id


def review_submission(attempt_id):
    valid_attempt_id(attempt_id)
    source = ROOT / 'submissions' / f'{attempt_id}.json'
    if not source.exists():
        raise ValueError('Submit the assessment before reviewing hidden tests.')
    with REVIEW_LOCK:
        attempt = json.loads(source.read_text())
        if not attempt.get('endedAt'):
            raise ValueError('This attempt has not ended.')
        target = ROOT / 'reviews' / f'{attempt_id}.json'
        paper_id = attempt.get('paperId')
        if target.exists():
            return with_corrections(json.loads(target.read_text()), paper_id)
        paper = load_paper(paper_id)
        private_path = ROOT / 'private' / f'{paper_id}.json'
        private = json.loads(private_path.read_text()) if private_path.exists() else {}
        questions = []
        earned = possible = 0
        for index, problem in enumerate(paper['problems']):
            item = {'id': problem['id'], 'title': problem['title'], 'kind': problem['kind']}
            hidden = private.get(problem['id'], [])
            if problem['kind'] != 'code' or not hidden:
                item.update({'pending': True, 'message': 'Manual grading required.' if problem['kind'] != 'code' else 'Hidden tests are not configured; correctness score pending.'})
                questions.append(item)
                continue
            if not isinstance(hidden, list) or any(not isinstance(c, dict) or not isinstance(c.get('args'), list) or len(c['args']) != problem['argCount'] or 'expected' not in c for c in hidden):
                raise ValueError('Invalid private test configuration.')
            validate_cases(problem, hidden)
            answer = attempt['answers'][index] if index < len(attempt.get('answers', [])) else {}
            cases = [{**case, 'hidden': False} for case in problem['cases']] + [{**case, 'hidden': True} for case in hidden]
            result = execute_code(problem, answer.get('code', ''), cases)
            passed = sum(case['status'] == 'PASS' for case in result['results'])
            weight = problem.get('points', 100 / len(paper['problems']))
            points = weight * passed / len(cases)
            earned += points
            possible += weight
            item.update({'passed': passed, 'total': len(cases), 'score': round(points, 2), 'maxScore': weight, 'cases': result['results']})
            questions.append(item)
        review = {'attemptId': attempt_id, 'assessment': paper['title'], 'gradedAt': datetime.now(timezone.utc).isoformat(),
                  'score': round(earned, 2), 'maxScore': round(possible, 2), 'questions': questions,
                  'timeUsedSeconds': attempt.get('timeUsedSeconds'),
                  'label': 'Automated coding correctness',
                  'note': 'Weighted public + hidden test pass rate. The full practice rubric (reasoning, complexity, explanation and time management) still needs manual grading.'}
        target.parent.mkdir(exist_ok=True)
        temporary = target.with_suffix('.tmp')
        temporary.write_text(json.dumps(review, indent=2))
        temporary.replace(target)
        return with_corrections(review, paper_id)


def with_corrections(review, paper_id):
    # Read fresh on every review (never cached), so corrections can be added after grading: {question id: {"wrong", "fix"}}.
    path = ROOT / 'corrections' / f'{paper_id}.json'
    review['corrections'] = json.loads(path.read_text()) if path.exists() else {}
    return review


PAPER_ID = r'[a-z][a-z0-9]*(?:-[a-z0-9]+)*-\d[a-z0-9]*(?:-[a-z0-9]+)*'
STATUSES = ('open', 'improving', 'fixed')
QUESTIONS = r'Q\d+[a-z]?(?:(?:/|, | and )Q\d+[a-z]?)*(?: part \d+)?'


def split_notes(text):
    """Cut a table cell into separate notes.

    Breaks at ';', and at ',' or '.' when a paper ID or question number follows, but not inside brackets or backticks.
    '; <paper ID> (' always breaks, because one unclosed bracket would otherwise swallow the rest of the cell."""
    notes, start, depth, code = [], 0, 0, False
    for i, char in enumerate(text):
        after = text[i + 1:]
        if char == '`':
            code = not code
        elif code:
            continue
        elif char in '([{':
            depth += 1
        elif char in ')]}':
            depth = max(0, depth - 1)
        elif (char == ';' and (depth == 0 or re.match(rf'\s*{PAPER_ID}(?::| \(| Q\d)', after))
              or depth == 0 and char in ',.' and re.match(rf'\s+(?:{PAPER_ID}|Q\d)', after)):
            notes.append(text[start:i])
            start, depth = i + 1, 0
    return [note.strip() for note in notes + [text[start:]] if note.strip()]


def unwrap(text):
    """'(like this)' becomes 'like this'; '(a) and (b)' is left alone."""
    text = text.strip().lstrip(':').strip()
    if text.startswith('(') and text.count('(') > text.count(')'):  # never closed
        return text[1:]
    return text[1:-1] if re.fullmatch(r'\([^()]*(?:\([^()]*\)[^()]*)*\)', text) else text


def read_evidence(text):
    """[{paper, when, notes: [{where, text}]}], one entry per paper, in the order it was written down."""
    entries = []
    for note in split_notes(text):
        lead = re.match(rf'`?({PAPER_ID})(?![\w\'’])`?', note)
        rest = note[lead.end():].strip() if lead else note
        where = re.match(QUESTIONS, rest)
        if where:
            rest = rest[where.end():].strip()
        when = lead and re.match(r'\((\d{1,2} [A-Z][a-z]{2}\b[^()]*)\):?', rest)
        if when:
            rest = rest[when.end():]
        item = {'where': where.group() if where else '', 'text': unwrap(rest)}
        if lead or not entries or not where and re.search(PAPER_ID, note):
            entries.append({'paper': lead.group(1) if lead else '', 'when': when.group(1) if when else '', 'notes': [item]})
        elif where:
            entries[-1]['notes'].append(item)
        else:  # a continuation of the note before it
            last = entries[-1]['notes'][-1]
            last['text'] = '; '.join(filter(None, [last['text'], item['text']]))
    return entries


def weak_spots():
    """Read the ranked tables in WEAK_SPOTS.md: one track per '## ' heading. The file is only ever read here."""
    try:
        text = (ROOT.parent / 'WEAK_SPOTS.md').read_text()
    except (OSError, UnicodeDecodeError):
        return {'updated': '', 'tracks': []}
    updated = re.search(r'^Last updated:\s*([^(\n]+)', text, re.M)
    tracks = []
    for line in text.splitlines():
        if line.startswith('## '):
            tracks.append({'name': line[3:].strip(), 'items': []})
            continue
        # Text may hold unescaped pipes: count from the left up to the status and from the right for the retest.
        cells = re.split(r'(?<!\\)\|', line.strip())[1:]
        if cells and not cells[-1].strip():
            cells.pop()
        if len(cells) < 5 or not cells[0].strip().isdigit():
            continue
        clean = lambda cell: cell.replace('\\|', '|').strip()
        at = next((i for i in range(2, len(cells) - 2) if clean(cells[i]).strip('*').lower() in STATUSES), 2)
        spot, evidence = clean('|'.join(cells[1:at])), clean('|'.join(cells[at + 1:-1]))
        # Newer evidence is sometimes appended to the last cell; a note there that opens with a paper is evidence.
        retest = split_notes(clean(cells[-1]))
        late = [note for note in retest if re.match(rf'{PAPER_ID}(?::| \(| Q\d)', note)]
        evidence = '; '.join(filter(None, [evidence, *late]))
        bold = re.match(r'\*\*(.+?)\*\*(.*)', spot)
        if not tracks:
            tracks.append({'name': 'Weak spots', 'items': []})
        tracks[-1]['items'].append({
            'rank': int(cells[0]), 'name': bold.group(1) if bold else spot, 'detail': unwrap(bold.group(2)) if bold else '',
            'status': clean(cells[at]).strip('*').lower(), 'evidence': read_evidence(evidence),
            'papers': sorted(set(re.findall(PAPER_ID, evidence))),
            'retest': '; '.join(note for note in retest if note not in late)})
    return {'updated': updated.group(1).strip(' .') if updated else '', 'tracks': [t for t in tracks if t['items']]}


class Handler(BaseHTTPRequestHandler):
    def send(self, status, data, content_type='application/json'):
        body = data if isinstance(data, bytes) else json.dumps(data).encode()
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get('Host') != f'127.0.0.1:{PORT}':
            return self.send(403, {'error': 'Use the loopback URL printed by the server.'})
        parsed = urlparse(self.path)
        try:
            if parsed.path == '/':
                page = 'index.html' if 'paper' in parse_qs(parsed.query) else 'home.html'
                self.send(200, (ROOT / page).read_bytes().replace(b'__TOKEN__', TOKEN.encode()).replace(b'__NAME__', APP_NAME.encode()), PAGE)
            elif parsed.path == '/weak-spots':
                self.send(200, weak_spots())
            elif parsed.path == '/paper':
                self.send(200, load_paper(parse_qs(parsed.query).get('id', [''])[0]))
            elif parsed.path == '/corrections':
                paper_id = load_paper(parse_qs(parsed.query).get('id', [''])[0])['id']  # validates the id
                self.send(200, with_corrections({}, paper_id)['corrections'])
            elif parsed.path == '/catalog':
                done = {json.loads(f.read_text()).get('paperId') for f in (ROOT / 'submissions').glob('*.json')}
                self.send(200, catalog(done))
            elif parsed.path.startswith('/static/') and parsed.path[8:] in STATIC:
                self.send(200, (ROOT / parsed.path.lstrip('/')).read_bytes(), STATIC[parsed.path[8:]])
            else:
                self.send(404, {'error': 'Not found.'})
        except ValueError as error:
            self.send(400, {'error': str(error)})
        except OSError:
            self.send(500, {'error': 'Local assessment files unavailable.'})

    def do_POST(self):
        if (self.headers.get('Host') != f'127.0.0.1:{PORT}' or
            self.headers.get('Origin') != ORIGIN or self.headers.get('X-Assessment-Token') != TOKEN):
            return self.send(403, {'error': 'Request origin or session token is invalid. Reload the page.'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 2_000_000:
                raise ValueError('Request must be between 1 byte and 2 MB.')
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                raise ValueError('Expected a JSON object.')
            if self.path == '/review':
                return self.send(200, review_submission(payload.get('id')))
            if self.path == '/run':
                return self.send(200, run_code(payload))
            if self.path in ('/submit', '/response'):
                attempt_id = valid_attempt_id(payload.get('id'))
                if self.path == '/submit' and not payload.get('endedAt'):
                    raise ValueError('End the attempt before submitting.')
                folder = ROOT / ('submissions' if self.path == '/submit' else 'responses')
                folder.mkdir(exist_ok=True)
                suffix = ''
                if self.path == '/response':
                    question_index = payload.get('responseIndex')
                    if type(question_index) is not int or not 0 <= question_index < 100:
                        raise ValueError('Invalid response index.')
                    suffix = f'-{question_index}'
                target = folder / f'{attempt_id}{suffix}.json'
                try:
                    with target.open('x') as file:
                        json.dump(payload, file, indent=2)
                except FileExistsError:
                    pass  # Retrying an interrupted submission is idempotent.
                return self.send(200, {'path': str(target)})
            self.send(404, {'error': 'Not found.'})
        except (ValueError, TypeError) as error:
            self.send(400, {'error': str(error)})
        except OSError:
            self.send(500, {'error': 'Local file or process error. Download your attempt as a backup.'})


if __name__ == '__main__':
    print(f'{APP_NAME}: {ORIGIN}', flush=True)
    ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
