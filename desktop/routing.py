"""Editable topology and Dijkstra's algorithm. Run this file after changing a link."""
import heapq
import itertools
import json
from pathlib import Path

# Each tuple means (first device, second device, delay in ms, required switch).
# These teaching weights are illustrative. Live devices use actual acknowledgements.
SCENARIOS = {
    "mesh": {
        "names": {"A": "Sender", "B": "Relay B", "C": "Relay C", "D": "Receiver"},
        "switches": ["Relay B", "Relay C"],
        "defaults": "11",
        "links": [("A", "B", 2, 0), ("B", "D", 3, 0),
                  ("A", "C", 4, 1), ("C", "D", 4, 1)],
        "target": "D"
    },
    "hybrid": {
        "names": {"A": "Laptop", "B": "Relay phone", "C": "Receiver"},
        "switches": ["Direct Wi-Fi", "Bluetooth", "Relay Wi-Fi"],
        "defaults": "011",
        "links": [("A", "C", 3, 0), ("A", "B", 9, 1), ("B", "C", 4, 2)],
        "target": "C"
    }
}


def dijkstra(graph, start, end):
    """Find the smallest total delay using a min-heap and a previous-device table."""
    best = {node: float("inf") for node in graph}
    best[start] = 0
    previous = {}
    queue = [(0, start)]
    order = []
    while queue:
        delay, node = heapq.heappop(queue)
        if delay != best[node]:
            continue
        order.append(node)
        if node == end:
            path = [end]
            while path[-1] != start:
                path.append(previous[path[-1]])
            return {"path": path[::-1], "delay": delay, "visited": order}
        for neighbor, weight in graph[node]:
            new_delay = delay + weight
            if new_delay < best[neighbor]:
                best[neighbor] = new_delay
                previous[neighbor] = node
                heapq.heappush(queue, (new_delay, neighbor))
    return {"path": [], "delay": None, "visited": order}


def solve(scenario, switches):
    graph = {name: [] for name in scenario["names"]}
    for a, b, delay, switch in scenario["links"]:
        if delay < 0:
            raise ValueError("Dijkstra requires nonnegative delays")
        if switches[switch] == "1":
            graph[a].append((b, delay))
            graph[b].append((a, delay))
    return dijkstra(graph, "A", scenario["target"])


def build_routes():
    # 4 mesh + 8 hybrid combinations. Precomputing them makes the intro work offline.
    models = {}
    for key, scenario in SCENARIOS.items():
        states = {}
        for bits in itertools.product("01", repeat=len(scenario["switches"])):
            switches = "".join(bits)
            states[switches] = solve(scenario, switches)
        models[key] = dict(scenario, states=states)
    return "const models = " + json.dumps(models, indent=2) + ";\n"


if __name__ == "__main__":
    output = Path(__file__).resolve().parents[1] / "web" / "routing.js"
    output.write_text(build_routes(), encoding="utf-8")
    print("Updated", output)
