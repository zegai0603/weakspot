import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import server

TABLE = r'''# Weak spots

Last updated: 3 Mar 2026 (after `loops-2`).

## Coding

| # | Weak spot | Status | Evidence | A retest should hit |
|---|---|---|---|---|
| 1 | **Quoting (Bayes)**: offer = E[V \| buy], no guess| open | odds-3 Q4, odds-7 Q1: mixed up P(v | type) and P(buy | v); Q2 (12 Nov): right| A skewed prior |
| 2 | **Total cost** (hidden loops; space) | improving | loops-1 (72: slow; used `a | b`; loops-2 (3 Feb, live): said O(n), true O(n^2)| Five snippets; loops-9 (space left out) |
| not a number | **Skipped** | open | x | y |
| 5 | **Chances**: P(A | B) is not P(A) | open | odds-3 | Two draws |
| 3 | No bold <b>here</b> | **Fixed** | | |
| 4 | too few | open |

Text | with | pipes | but | no | rank
'''


class WeakSpotTests(unittest.TestCase):
    def parse(self, text=None):
        with tempfile.TemporaryDirectory() as directory, patch.object(server, 'ROOT', Path(directory) / 'assessment'):
            if text is not None:
                (Path(directory) / 'WEAK_SPOTS.md').write_text(text)
            return server.weak_spots()

    def test_pipes_in_cells_do_not_shift_the_columns(self):
        data = self.parse(TABLE)
        self.assertEqual(data['updated'], '3 Mar 2026')
        self.assertEqual([track['name'] for track in data['tracks']], ['Coding'])
        first, second, chances, third = data['tracks'][0]['items']
        self.assertEqual((first['rank'], first['name'], first['status']), (1, 'Quoting (Bayes)', 'open'))
        self.assertEqual(first['detail'], 'offer = E[V | buy], no guess')
        self.assertEqual(first['retest'], 'A skewed prior')
        self.assertEqual(first['papers'], ['odds-3', 'odds-7'])
        self.assertEqual(first['evidence'], [
            {'paper': 'odds-3', 'when': '', 'notes': [{'where': 'Q4', 'text': ''}]},
            {'paper': 'odds-7', 'when': '', 'notes': [{'where': 'Q1', 'text': 'mixed up P(v | type) and P(buy | v)'},
                                                     {'where': 'Q2', 'text': '(12 Nov): right'}]}])
        self.assertEqual((chances['detail'], chances['status'], chances['retest']), ('P(A | B) is not P(A)', 'open', 'Two draws'))
        self.assertEqual((third['name'], third['status'], third['evidence'], third['retest']), ('No bold <b>here</b>', 'fixed', [], ''))

    def test_unclosed_bracket_and_evidence_in_the_last_cell(self):
        item = self.parse(TABLE)['tracks'][0]['items'][1]
        self.assertEqual([entry['paper'] for entry in item['evidence']], ['loops-1', 'loops-2', 'loops-9'])
        self.assertEqual(item['evidence'][0]['notes'][0]['text'], '72: slow; used `a | b`')
        self.assertEqual((item['evidence'][1]['when'], item['evidence'][1]['notes'][0]['text']), ('3 Feb, live', 'said O(n), true O(n^2)'))
        self.assertEqual(item['retest'], 'Five snippets')

    def test_missing_or_malformed_file_is_empty(self):
        for text in (None, '', 'no table', '| 1 |\n||||||\n## Only a heading'):
            with self.subTest(text=text):
                self.assertEqual(self.parse(text)['tracks'], [])


if __name__ == '__main__':
    unittest.main()
