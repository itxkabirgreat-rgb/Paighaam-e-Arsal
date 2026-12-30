"""Create independent, bookmarkable pages. All assets are relative for offline use."""
from pathlib import Path

PAGES = {
    "index": ("Network simulator", "studio", "Connect devices, change link weights and watch packets find a route."),
    "mesh": ("Mesh routing", "mesh", "Route a message through B or C and see how the network heals."),
    "hybrid": ("Hybrid relay", "mesh", "Switch between direct Wi-Fi and a Bluetooth relay."),
    "tour": ("Guided demo", "mesh", "Follow one message through a network failure and recovery."),
    "builder": ("Network builder", "lab", "Drag devices, change link weights and choose a sender and receiver."),
    "algorithms": ("Algorithm arena", "lab", "Run two algorithms on the same network and compare their decisions."),
    "failures": ("Failure lab", "lab", "Find weak links, trigger outages and recover the network."),
    "messages": ("Message queue", "messages", "Manage waiting messages, emergency priority and duplicate delivery."),
    "activity": ("Activity & replay", "activity", "Inspect past routes, replay changes and export your results."),
    "field": ("Device map", "field", "Discover phones, route by signal and battery, and send an SOS."),
    "live": ("Original relay", "live", "Connect a Windows laptop and two Android phones on a local network."),
    "guide": ("Field guide", "guide", "Presentation notes, device setup and the data structures behind the project.")
}
def build():
    root=Path(__file__).resolve().parents[1]/'web'
    for page,(title,script,description) in PAGES.items():
        extra='<script src="scene.js"></script>' if script in ('mesh','lab','activity','field') else ''
        if script in ('studio','field','mesh'):
            extra+='<script src="devices.js"></script>'
        if script=='studio':
            extra+='<script src="topology.js"></script><script src="experiments.js"></script><script src="show.js"></script>'
        if script=='live':extra+='<script src="wire.js"></script>'
        if script=='field':
            extra+='<link rel="stylesheet" href="field.css"><script src="wire.js"></script><script src="mailbox.js"></script><script src="signals.js"></script><link rel="stylesheet" href="voice/voice.css"><script src="voice/voice.js"></script>'
        (root/(page+'.html')).write_text(f'''<!doctype html>
<html lang="en" data-theme="violet">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#090b16">
<meta name="description" content="{description}">
<title>{title} · Paighaam-e-Arsal</title>
<link rel="icon" href="plane.svg">
<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="workspace.css">
<link rel="stylesheet" href="presentation.css">
</head>
<body data-page="{page}">
<aside id="side" aria-label="Workspace"></aside>
<main>
<header><h1>{title}</h1><div id="headTools"></div></header>
<section id="content" aria-label="{title}"></section>
</main>
<dialog id="popup"></dialog>
<div role="status" id="toast" hidden></div>
<script src="engine.js"></script><script src="app.js"></script>{extra}<script src="{script}.js"></script>
</body></html>
''',encoding='utf-8')
if __name__=='__main__':
    build()
