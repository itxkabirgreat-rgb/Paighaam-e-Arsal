"""Algorithms for the editable network. Delay and connection cost are separate weights."""
import heapq
from math import isfinite
from time import perf_counter_ns


class Link:
    """One entry in a device's linked list of neighbors."""
    def __init__(self, other, edge, next_link):
        self.other = other
        self.edge = edge
        self.next = next_link


class Graph:
    def __init__(self, model):
        points, links = model['nodes'], model['edges']
        if not 1 <= len(points) <= 100 or len(links) > 600:
            raise ValueError('Keep between 1 and 100 devices and up to 600 links.')
        ids = [p['id'] for p in points]
        if len(set(ids)) != len(ids) or not all(isinstance(i,str) and i.isalnum() and 1 <= len(i) <= 6 for i in ids):
            raise ValueError('Each device needs a different ID.')
        # The dictionary indexes the head of each linked list by device ID.
        self.head = {p['id']: None for p in points if p.get('on',True)}
        self.edges = []
        pairs = set()
        for e in links:
            a,b = e['a'], e['b']
            pair = tuple(sorted([a,b]))
            if a not in ids or b not in ids or a == b or pair in pairs:
                raise ValueError('Invalid or repeated link.')
            pairs.add(pair)
            if not all(type(e[k]) is int and 1 <= e[k] <= 999 for k in ('delay','cost')):
                raise ValueError('Weights must be integers from 1 to 999.')
            if not e.get('on',True) or a not in self.head or b not in self.head:
                continue
            self.edges.append(e)
            self.head[a] = Link(b,e,self.head[a])
            self.head[b] = Link(a,e,self.head[b])
        self.nodes = sorted(self.head)
        self.index = {v:i for i,v in enumerate(self.nodes)}

    def neighbors(self,node):
        link = self.head[node]
        while link:
            yield link.other, link.edge
            link = link.next


def path_result(graph, start, end, dist, parent, steps, checks):
    path = []
    delay = None
    if end in graph.index and isfinite(dist[graph.index[end]]):
        delay = dist[graph.index[end]]
        node = end
        while node != start:
            path.append(node)
            node = parent[node]
        path.append(start)
        path.reverse()
    return dict(path=path, delay=delay, steps=steps, checks=checks,
                distances={v:(d if isfinite(d) else None) for v,d in zip(graph.nodes,dist)})


def shortest(graph, start, end, distributed=False):
    index = graph.index
    dist = [float('inf')] * len(index)
    parent, steps, checks = {}, [], 0
    if start not in index:
        return path_result(graph,start,end,dist,parent,steps,checks)
    dist[index[start]] = 0
    if not distributed:
        queue = [(0,start)]
        while queue:
            total,u = heapq.heappop(queue)
            if total != dist[index[u]]:
                continue
            steps.append(f'Visit {u} at {total} ms')
            for v,e in graph.neighbors(u):
                checks += 1
                alt = total + e['delay']
                if alt < dist[index[v]]:
                    dist[index[v]] = alt
                    parent[v] = u
                    heapq.heappush(queue,(alt,v))
    else:
        # Bellman-Ford. One exchange per round, using only the previous round's estimates.
        for turn in range(1,len(index)):
            old = dist.copy()
            changed = set()
            for u in graph.nodes:
                for v,e in graph.neighbors(u):
                    checks += 1
                    alt = old[index[u]] + e['delay']
                    if alt < dist[index[v]]:
                        dist[index[v]] = alt
                        parent[v] = u
                        changed.add(v)
            notes = [f'{v} via {parent[v]} = {dist[index[v]]} ms' for v in sorted(changed)]
            steps.append(f'Round {turn} · '+(', '.join(notes) or 'No estimates changed'))
            if not changed:
                break
    return path_result(graph,start,end,dist,parent,steps,checks)


class UnionFind:
    def __init__(self,nodes):
        self.parent = {x:x for x in nodes}
        self.size = {x:1 for x in nodes}

    def find(self,x):
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def join(self,x,y):
        x,y = self.find(x),self.find(y)
        if x == y:
            return False
        if self.size[x] < self.size[y]:
            x,y = y,x
        self.parent[y] = x
        self.size[x] += self.size[y]
        return True


def spanning(graph,start,kruskal=False):
    chosen,steps,total,checks = [],[],0,0

    def take(a,b,cost):
        nonlocal total
        chosen.append([a,b])
        total += cost
        steps.append(f'Add {a} – {b} · cost {cost}')

    if kruskal:
        groups = UnionFind(graph.nodes)
        for e in sorted(graph.edges,key=lambda x:(x['cost'],x['a'],x['b'])):
            a,b = e['a'],e['b']
            checks += 1
            if groups.join(a,b):
                take(a,b,e['cost'])
            else:
                steps.append(f'Skip {a} – {b} · cycle')
    else:
        # Prim restarts once per unreachable group to produce a minimum spanning forest.
        seen, queue = set(), []

        def visit(node):
            seen.add(node)
            for v,e in graph.neighbors(node):
                if v not in seen:
                    heapq.heappush(queue,(e['cost'],node,v))

        for root in [start]+graph.nodes:
            if root in seen or root not in graph.head:
                continue
            visit(root)
            while queue:
                cost,u,v = heapq.heappop(queue)
                checks += 1
                if v not in seen:
                    take(u,v,cost)
                    visit(v)
    return dict(edges=chosen,cost=total,steps=steps,checks=checks)


def health(graph):
    """DFS discovery times and low links locate critical devices and bridges."""
    entered, low, critical, bridges, groups = {}, {}, set(), [], []

    def walk(u, parent, group):
        entered[u] = low[u] = len(entered)
        group.append(u)
        children = 0
        for v,_ in graph.neighbors(u):
            if v == parent:
                continue
            if v in entered:
                low[u] = min(low[u],entered[v])
                continue
            children += 1
            walk(v,u,group)
            low[u] = min(low[u],low[v])
            if parent is not None and low[v] >= entered[u]:
                critical.add(u)
            if low[v] > entered[u]:
                bridges.append(sorted([u,v]))
        if parent is None and children > 1:
            critical.add(u)

    for u in graph.nodes:
        if u not in entered:
            groups.append([])
            walk(u,None,groups[-1])
    return dict(critical=sorted(critical),bridges=sorted(bridges),groups=[sorted(g) for g in groups])


def analyze(model):
    graph=Graph(model)
    start,end=model['start'],model['end']
    result = {'health':health(graph)}
    for name,fn in [
        ('dijkstra', lambda:shortest(graph,start,end)),
        ('bellman', lambda:shortest(graph,start,end,True)),
        ('prim',lambda:spanning(graph,start)),
        ('kruskal',lambda:spanning(graph,start,True))
    ]:
        clock=perf_counter_ns()
        result[name]=fn()
        result[name]['ms']=round((perf_counter_ns()-clock)/1e6,4)
    return result
