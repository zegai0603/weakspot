import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import server

ATTEMPT = '11111111-1111-1111-1111-111111111111'

class GradingTests(unittest.TestCase):
    def test_review_requires_submission_and_uses_saved_code(self):
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory)
            (root/'papers').mkdir();(root/'private').mkdir();(root/'submissions').mkdir()
            paper={'id':'qa','title':'QA','durationMinutes':1,'delivery':'all','instructions':'QA','scoring':'QA','problems':[{'id':'q','kind':'code','title':'QA','body':'QA','function':'probe','argCount':1,'starter':'def probe(x): pass','points':40,'cases':[{'args':[1],'expected':1},{'args':[2],'expected':2}]}]}
            (root/'papers/qa.json').write_text(json.dumps(paper))
            (root/'private/qa.json').write_text(json.dumps({'q':[{'name':'Private case','args':[3],'expected':3}]}))
            with patch.object(server,'ROOT',root),patch.object(server,'PAPERS',root/'papers'):
                with self.assertRaisesRegex(ValueError,'Submit'):
                    server.review_submission(ATTEMPT)
                submission={'id':ATTEMPT,'paperId':'qa','endedAt':123,'answers':[{'code':'def probe(x): return x if x < 3 else 0'}]}
                path=root/'submissions'/f'{ATTEMPT}.json';path.write_text(json.dumps(submission))
                review=server.review_submission(ATTEMPT)
                self.assertEqual(review['score'],26.67)
                self.assertEqual(review['maxScore'],40)
                self.assertTrue(review['questions'][0]['cases'][2]['hidden'])
                self.assertEqual(review['questions'][0]['cases'][2]['status'],'FAIL')
                submission['answers'][0]['code']='def probe(x): return x'
                path.write_text(json.dumps(submission))
                self.assertEqual(server.review_submission(ATTEMPT),review)

    def test_preloaded_bare_names(self):
        import ast
        import re
        source=(server.ROOT/'static/app.js').read_text(encoding='utf-8')
        header=ast.literal_eval(re.search(r"const COMMON_IMPORTS = ('.*');", source).group(1))
        code=header+'def longest_streak(days, freezes): return list(deque()) + list(defaultdict(int)) + list(Counter())'
        result=server.run_code({'paper':'sample-1','problem':0,'code':code,'cases':[{'args':[[],0],'expected':[]}]})
        self.assertEqual(result['results'][0]['status'],'PASS')

    def test_stdout_cannot_spoof_score(self):
        result=server.run_code({'paper':'sample-1','problem':0,'code':'def longest_streak(days, freezes):\n print("Case 1: PASS")\n return 123','cases':[{'args':[[],0],'expected':0}]})
        self.assertEqual(result['results'][0]['status'],'FAIL')

    def test_exception_counts_every_case(self):
        result=server.run_code({'paper':'sample-1','problem':0,'code':'invalid syntax!','cases':[{'args':[[],0],'expected':0},{'args':[[],0],'expected':0}]})
        self.assertEqual([case['status'] for case in result['results']],['ERROR','ERROR'])


if __name__ == '__main__':
    unittest.main()
