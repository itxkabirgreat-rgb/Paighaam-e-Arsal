"""Tests for the editable network and its browser implementation."""
from pathlib import Path
import copy
import json
import random
import shutil
import subprocess
import unittest
from desktop.graph import analyze

ROOT = Path(__file__).resolve().parents[1]


def sample():
    return dict(nodes=[dict(id=i,on=True) for i in 'ABCDEFG'],
                edges=[dict(a=u,b=v,delay=int(d),cost=int(c),on=True) for u,v,d,c in
                       'AB24 AC62 BC34 BD23 CD42 DE34 DF61 EF22 EG35 FG32'.split()],
                start='A',end='G')


class LabTests(unittest.TestCase):
    def test_critical_and_groups(self):
        g = sample()
        self.assertEqual(analyze(g)['health']['critical'],['D'])
        g['nodes'][3]['on']=False
        r = analyze(g)
        self.assertEqual(r['health']['groups'],[list('ABC'),list('EFG')])
        self.assertIsNone(r['bellman']['delay'])
        self.assertEqual(r['dijkstra']['path'],[])
        self.assertEqual(len(r['prim']['edges']),4)
        self.assertEqual(r['kruskal']['cost'],r['prim']['cost'])

    def test_bridges(self):
        g = sample()
        g['edges'][0]['on'] = False
        self.assertEqual(analyze(g)['health']['bridges'],[['A','C']])

    def test_cost_is_distinct_from_delay(self):
        g = sample()
        r = analyze(g)
        self.assertEqual(r['dijkstra']['delay'],10)
        self.assertEqual(r['bellman']['path'],list('ABDEG'))
        self.assertEqual(r['prim']['cost'],12)
        self.assertEqual(r['kruskal']['cost'],12)
        g['edges'].append(dict(a='A',b='G',delay=4,cost=50,on=True))
        r = analyze(g)
        self.assertEqual(r['dijkstra']['delay'],4)
        self.assertEqual(r['prim']['cost'],12)
        self.assertEqual(r['health']['critical'],[])

    def test_invalid(self):
        g = sample()
        for d in (0, -2, 1000, 4.2, True):
            g['edges'][1]['delay'] = d
            with self.assertRaises(ValueError):
                analyze(g)
        g = sample()
        g['edges'].append(dict(a='B',b='A',delay=2,cost=2,on=True))
        with self.assertRaises(ValueError):
            analyze(g)

    def test_random_graphs(self):
        rng=random.Random(2026)
        graphs=[]
        for i in range(120):
            g=sample()
            for e in g['edges']:
                e.update(on=rng.random()>.2,delay=rng.randrange(1,10),cost=rng.randrange(1,10))
            for n in g['nodes']:
                n['on']=rng.random()>.14
            g['start'],g['end']=rng.sample('ABCDEFG',2)
            r=analyze(g)
            self.assertEqual(r['dijkstra']['distances'],r['bellman']['distances'])
            self.assertEqual(r['prim']['cost'],r['kruskal']['cost'])
            self.assertEqual(len(r['prim']['edges']),sum(n['on'] for n in g['nodes'])-len(r['health']['groups']))
            # Independent check for each critical device by removing it.
            for j,n in enumerate(g['nodes']):
                if n['on']:
                    broken=copy.deepcopy(g)
                    broken['nodes'][j]['on']=False
                    groups=analyze(broken)['health']['groups']
                    self.assertEqual(len(groups)>len(r['health']['groups']), n['id'] in r['health']['critical'])
            graphs.append(g)
        if shutil.which("node"):
            raw=subprocess.check_output(['node','tests/browser-check.js'],cwd=ROOT,input=json.dumps(graphs).encode())
            for g,other in zip(graphs,json.loads(raw),strict=True):
                result=analyze(g)
                for k in ('dijkstra','bellman','prim','kruskal'):
                    result[k].pop('ms')
                    other[k].pop('ms')
                self.assertEqual(result,other)
