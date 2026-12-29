"""Check the presentation simulator, including every device outage pattern."""
import json
from html.parser import HTMLParser
from pathlib import Path
import shutil
import subprocess
import unittest

from desktop.graph import analyze
from desktop.pages import PAGES

ROOT = Path(__file__).resolve().parents[1]


class LocalAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.paths = []

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in ('href', 'src') and value and not value.startswith('#'):
                self.paths.append(value.split('#')[0].split('?')[0])


class SimulatorTests(unittest.TestCase):
    @unittest.skipUnless(shutil.which('node'), 'Requires Node.js')
    def test_network_edits_and_all_outage_patterns(self):
        output = subprocess.check_output(['node', 'tests/check_simulator.js'], cwd=ROOT)
        data = json.loads(output)
        model = data['mesh']
        self.assertEqual(len(data['costs']), 128)
        for mask, expected in enumerate(data['costs']):
            with self.subTest(mask=mask):
                for i, node in enumerate(model['nodes']):
                    node['on'] = bool(mask & (1 << i))
                results = analyze(model)
                for algorithm in ('dijkstra', 'bellman'):
                    self.assertEqual(results[algorithm]['delay'], expected)

    @unittest.skipUnless(shutil.which('node'), 'Requires Node.js')
    def test_races_walkthrough_and_drills(self):
        subprocess.run(['node', 'tests/check_experiments.js'], cwd=ROOT, check=True)

    def test_offline_pages_and_assets(self):
        for page in PAGES:
            parser = LocalAssets()
            parser.feed((ROOT / 'web' / (page + '.html')).read_text(encoding='utf-8'))
            self.assertIn('app.js', parser.paths)
            for relative in parser.paths:
                self.assertTrue((ROOT / 'web' / relative).is_file(), (page, relative))
