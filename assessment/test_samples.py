"""The sample papers must validate, and correct solutions must pass every hidden test."""
import json
import unittest

import server

SOLUTIONS = {
    ('sample-1', 'q1'): '''
def longest_streak(days, freezes):
    days = sorted(set(days))
    left = best = 0
    for right, day in enumerate(days):
        while day - days[left] - (right - left) > freezes:
            left += 1
        best = max(best, right - left + 1)
    return best
''',
    ('sample-1', 'q2'): '''
def fill_orders(stock, orders):
    left = dict(stock)
    for item, quantity in orders:
        if left.get(item, 0) >= quantity:
            left[item] -= quantity
    return sorted([item, count] for item, count in left.items() if count)
''',
    ('sample-2', 'q1'): '''
def repair_times(arrivals, minutes):
    clock, finish = 0, [0] * len(arrivals)
    for person in sorted(range(len(arrivals)), key=lambda i: arrivals[i]):
        clock = max(clock, arrivals[person]) + minutes
        finish[person] = clock
    return finish
''',
}


class SampleTests(unittest.TestCase):
    def check(self, paper_id, question, code):
        hidden = json.loads((server.ROOT / 'private' / f'{paper_id}.json').read_text(encoding='utf-8'))[question['id']]
        results = server.execute_code(question, code, question['cases'] + hidden)['results']
        self.assertEqual([r['name'] for r in results if r['status'] != 'PASS'], [])

    def test_papers_validate_and_solutions_pass(self):
        for paper_id in ('sample-1', 'sample-2'):
            for question in server.validate_assessment(paper_id)['problems']:
                if question['kind'] == 'code':
                    with self.subTest(paper=paper_id, question=question['id']):
                        self.check(paper_id, question, SOLUTIONS[paper_id, question['id']])

    def test_corrections_pass(self):
        fixes = server.with_corrections({}, 'sample-1')['corrections']
        for question in server.load_paper('sample-1')['problems']:
            self.check('sample-1', question, fixes[question['id']]['fix'])


if __name__ == '__main__':
    unittest.main()
