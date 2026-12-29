import unittest
import json
import server
from server import run_code, catalog

class RunnerTests(unittest.TestCase):
    def test_custom_cases_and_tuple_normalization(self):
        result = run_code({'paper': 'sample-1', 'problem': 1, 'code': 'def fill_orders(stock, orders): return (0, 0)', 'cases': [{'args': [[], []], 'expected': [0, 0]}]})
        self.assertIn('Case 1: PASS', result['output'])

    def test_runtime_and_syntax_errors(self):
        for code, error in [('def longest_streak(days, freezes): raise ValueError("test")', 'ValueError: test'), ('def broken(', 'SyntaxError')]:
            with self.subTest(error=error):
                self.assertIn(error, run_code({'paper': 'sample-1', 'problem': 0, 'code': code})['output'])

    def test_input_mutation(self):
        result = run_code({'paper': 'sample-1', 'problem': 0, 'code': 'def longest_streak(days, freezes):\n days.clear()\n return 0', 'cases': [{'args': [[1], 0], 'expected': 0}]})
        self.assertIn('FAIL', result['output'])
        self.assertIn('Input was modified', result['output'])

    def test_invalid_requests(self):
        for payload in [{'problem': 0}, {'paper': 'sample-1', 'problem': -1}, {'paper': 'sample-1', 'problem': 0, 'code': '', 'cases': []},
                        {'paper': 'sample-1', 'problem': 0, 'code': '', 'cases': [{'args': [], 'expected': []}]}]:
            with self.assertRaises(ValueError):
                run_code(payload)

    def test_text_outside_ascii(self):
        self.assertIn(' · ', server.load_paper('sample-1')['title'])
        result = run_code({'paper': 'sample-1', 'problem': 0, 'code': 'def longest_streak(days, freezes):\n print("5 → 6 ✓")\n return "é"', 'cases': [{'args': [[], 0], 'expected': 'é'}]})
        self.assertEqual(result['results'][0]['status'], 'PASS')
        self.assertIn('5 → 6 ✓\nCase 1: PASS', result['output'])

    def test_timeout(self):
        result = run_code({'paper': 'sample-1', 'problem': 0, 'code': 'import time\ntime.sleep(20)'})
        self.assertIn('time limit exceeded', result['output'])

class CorrectionTests(unittest.TestCase):
    def test_corrections_attach_fresh_and_default_to_empty(self):
        path = server.ROOT / 'corrections' / 'zz-correction-test.json'
        path.parent.mkdir(exist_ok=True)
        try:
            self.assertEqual(server.with_corrections({}, 'zz-correction-test')['corrections'], {})
            path.write_text(json.dumps({'q1': {'wrong': 'w', 'fix': 'f'}}))
            self.assertEqual(server.with_corrections({}, 'zz-correction-test')['corrections']['q1']['fix'], 'f')
        finally:
            path.unlink(missing_ok=True)

class PastAttemptTests(unittest.TestCase):
    def test_each_attempt_keeps_its_own_corrections(self):
        import tempfile
        from pathlib import Path
        from unittest.mock import patch
        paper = {'id': 'redo-1', 'title': 'Redo', 'durationMinutes': 0, 'delivery': 'all', 'instructions': '', 'scoring': '',
                 'problems': [{'id': 'q1', 'kind': 'written', 'title': 'Explain', 'body': '<p>Explain.</p>'}]}
        with tempfile.TemporaryDirectory() as directory, patch.object(server, 'ROOT', Path(directory)), patch.object(server, 'PAPERS', Path(directory) / 'papers'):
            def write(name, value):
                path = Path(directory) / f'{name}.json'
                path.parent.mkdir(exist_ok=True)
                path.write_text(json.dumps(value))
            write('papers/redo-1', paper)
            self.assertEqual(server.past_attempts('redo-1'), [])
            for name, ended in [('b-first', 1), ('a-second', 2)]:
                write(f'submissions/{name}', {'id': name, 'paperId': 'redo-1', 'endedAt': ended, 'answers': [{'written': f'answer {ended}'}]})
            write('corrections/redo-1', {'q1': {'wrong': 'old'}})
            # An unmarked retake must not show the first attempt's corrections as its own.
            self.assertEqual([(a['id'], a['questions']['q1']['answer'], a['corrections']) for a in server.past_attempts('redo-1')],
                             [('a-second', 'answer 2', {}), ('b-first', 'answer 1', {'q1': {'wrong': 'old'}})])
            self.assertEqual(server.corrections('redo-1')['q1']['wrong'], 'old')
            write('corrections/a-second', {'q1': {'wrong': 'new'}})
            self.assertEqual([a['corrections']['q1']['wrong'] for a in server.past_attempts('redo-1')], ['new', 'old'])
            self.assertEqual(server.corrections('redo-1')['q1']['wrong'], 'new')
            self.assertEqual(server.with_corrections({'attemptId': 'b-first'}, 'redo-1')['corrections']['q1']['wrong'], 'old')

class ReusablePaperTests(unittest.TestCase):
    def test_arbitrary_function_and_written_questions(self):
        import tempfile
        import json
        from pathlib import Path
        from unittest.mock import patch
        import server
        paper = {'id': 'test-paper', 'title': 'Mixed test', 'durationMinutes': 20,
                 'delivery': 'all', 'instructions': 'Practice', 'scoring': 'Practice',
                 'problems': [
                     {'id': 'w', 'kind': 'written', 'title': 'Explain', 'body': '<p>Explain.</p>'},
                     {'id': 'c', 'kind': 'code', 'title': 'Example', 'body': '<p>Example.</p>',
                      'function': 'double', 'argCount': 1, 'starter': 'def double(x): pass',
                      'cases': [{'args': [3], 'expected': 6}, {'args': [0], 'expected': 0}]}]}
        with tempfile.TemporaryDirectory() as directory, patch.object(server, 'PAPERS', Path(directory)):
            path = Path(directory) / 'test-paper.json'
            path.write_text(json.dumps(paper))
            self.assertEqual(server.load_paper('test-paper')['durationMinutes'], 20)
            result = server.run_code({'paper': 'test-paper', 'problem': 1, 'code': 'def double(x): return x*2'})
            self.assertEqual(result['output'].count('PASS'), 2)
            with self.assertRaises(ValueError):
                server.run_code({'paper': 'test-paper', 'problem': 0, 'code': ''})
            paper['problems'][1]['id'] = 'w'
            path.write_text(json.dumps(paper))
            with self.assertRaises(ValueError):
                server.load_paper('test-paper')
        with self.assertRaises(ValueError):
            server.load_paper('../server')

class ClassRunnerTests(unittest.TestCase):
    def test_stateful_calls_and_fresh_instances(self):
        from server import execute_code, validate_cases
        problem={'className':'CounterBox','methods':['add','value'],'argCount':2}
        cases=[{'args':[[3],[['add',[4]],['value',[]],['add',[-2]],['value',[]]]],'expected':[None,7,None,5]}, {'args':[[1],[['value',[]]]],'expected':[1]}]
        validate_cases(problem,cases)
        code='class CounterBox:\n def __init__(self, n): self.n=n\n def add(self, n): self.n+=n\n def value(self): return self.n'
        result=execute_code(problem,code,cases)
        self.assertEqual([r['status'] for r in result['results']],['PASS','PASS'])
        with self.assertRaises(ValueError):
            validate_cases(problem,[{'args':[[],[['__class__',[]]]],'expected':[]}])

    def test_error_does_not_reuse_previous_case_result(self):
        from server import execute_code
        result=execute_code({'function':'probe'},'def probe(x):\n if x==2: raise ValueError("case failed")\n return x',[{'args':[1],'expected':1},{'args':[2],'expected':2},{'args':[3],'expected':3}])
        self.assertEqual([r['status'] for r in result['results']],['PASS','ERROR','PASS'])


class CatalogTests(unittest.TestCase):
    def test_grouped_naturally_sorted_with_submitted_marks(self):
        import tempfile
        from pathlib import Path
        from unittest.mock import patch
        titles = {'a-10': 'Mine · Coding Drill 10 — Graphs', 'a-2': 'Mine · Coding Drill 2 — Loops', 'b-1': 'Theirs · Coding Paper 1 — First', 'c-1': 'Loose title'}
        with tempfile.TemporaryDirectory() as directory, patch.object(server, 'PAPERS', Path(directory)):
            for paper_id, title in titles.items():
                (Path(directory) / f'{paper_id}.json').write_text(json.dumps({
                    'id': paper_id, 'title': title, 'durationMinutes': 0, 'delivery': 'all', 'instructions': '', 'scoring': '',
                    'problems': [{'id': 'w', 'kind': 'written', 'title': 'Explain', 'body': '<p>Explain.</p>'}]}))
            items = catalog({'a-2'})
        self.assertEqual([item['id'] for item in items], ['b-1', 'a-2', 'a-10', 'c-1'])
        self.assertEqual([item['submitted'] for item in items], [False, True, False, False])
        self.assertEqual((items[1]['company'], items[1]['track'], items[1]['kind'], items[1]['label']), ('Mine', 'Coding', 'Drill', '2 — Loops'))
        self.assertEqual((items[3]['group'], items[3]['label']), ('Other', 'Loose title'))


if __name__ == '__main__':
    unittest.main()
