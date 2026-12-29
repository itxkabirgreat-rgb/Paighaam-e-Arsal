"""Render a silent, screen-share friendly introduction using Python, Skia and FFmpeg."""
import math
from pathlib import Path
import subprocess
import sys

import skia as sk


HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
from desktop.routing import SCENARIOS, solve

W, H, FPS = 1920, 1080, 30
duration = 25
blue, mint, dim, white, red = 0xFF548FFF, 0xFF55E5F9, 0xFF96AFD3, 0xFFF5FAFF, 0xFFFF797E
face = sk.Typeface.MakeFromFile(str(HERE / "spacegrotesk.ttf"))
surface = sk.Surface(W, H)
c = surface.getCanvas()
pi = math.pi


def color(value, opacity):
    return (value & 0xffffff) | (round(min(max(opacity, 0), 1) * 255) << 24)


def paint(col, alpha=1, weight=0):
    p = sk.Paint(Color=color(col, alpha), AntiAlias=True)
    if weight:
        p.setStyle(sk.Paint.kStroke_Style)
        p.setStrokeWidth(weight)
        p.setStrokeCap(sk.Paint.kRound_Cap)
    return p


def text(string, x, y, size, col=white, opacity=1, center=False, bold=False):
    font = sk.Font(face, size)
    font.setEmbolden(bold)
    font.setSubpixel(True)
    if center:
        x -= font.measureText(string) / 2
    c.drawString(string, x, y, font, paint(col, opacity))


def box(x, y, w, h, radius, col, alpha=1, weight=0):
    c.drawRoundRect(sk.Rect.MakeXYWH(x, y, w, h), radius, radius, paint(col, alpha, weight))


def glow(x, y, r, col, alpha):
    p = sk.Paint()
    p.setShader(sk.GradientShader.MakeRadial((x, y), r, [color(col, alpha), color(col, 0)]))
    c.drawCircle(x, y, r, p)


def curve(points, col, width, alpha):
    p = sk.Path()
    p.moveTo(*points[0])
    for point in points[1:]:
        p.lineTo(*point)
    c.drawPath(p, paint(col, alpha, width))


def smooth(x):
    x = min(1, max(0, x))
    return x*x*(3-2*x)


def brand(x, y, scale, alpha=1):
    c.save()
    c.translate(x, y)
    c.scale(scale, scale)
    for pos, col in [([(-26,4),(-4,-30),(28,-30),(18,-14),(2,-14),(-10,4)],mint),
                     ([(26,-4),(4,30),(-28,30),(-18,14),(-2,14),(10,-4)],blue)]:
        p = sk.Path()
        p.addPoly(pos, True)
        c.drawPath(p, paint(col, alpha))
    c.restore()


def backdrop():
    c.clear(0xff060b18)
    glow(1410, 510, 1000, 0xFF153B83, .49)
    glow(90, 40, 800, 0xFF133C6F, .28)
    for i in range(0, W, 40):
        for j in range(0, H, 40):
            c.drawCircle(i, j, 1.3, paint(blue, .25))
    for i in range(39):
        curve([(x, 930 + i*6 + (80 + i)*math.sin(x/310+i*.035) + 38*math.sin(x/148+i*.05))
               for x in range(-10, W+16, 10)], blue, 1.2, .19)
    return surface.makeImageSnapshot()


background = backdrop()

chapters = [
    (3.5, "mesh", "11", "Choose the", "fastest path.", "Dijkstra adds each link’s delay.", "The route through B takes 5 ms."),
    (7.5, "mesh", "01", "Relay B", "goes offline.", "A new route through C takes 8 ms.", "The message can still reach D."),
    (11.5, "mesh", "00", "No route?", "Hold the message.", "With both relays offline, the queue", "keeps the message until a link returns."),
    (15, "mesh", "10", "B is back.", "Send again.", "The queue releases the oldest", "waiting message first."),
    (18, "hybrid", "011", "Laptop Wi-Fi", "is off.", "A sends to B over Bluetooth.", "B forwards to C over local Wi-Fi."),
    (22, "hybrid", "111", "Wi-Fi returns.", "Go direct.", "When C is reachable from A, the", "next message can skip the relay.")
]


def device(x, y, key, name, online, active, t):
    col = (mint if active else dim) if online else red
    if active:
        glow(x, y, 150, blue, .34)
        c.drawCircle(x, y, 76 + (t % 1.6)*19, paint(mint, .38*(1-t%1.6/1.6), 2))
    c.drawCircle(x, y, 72, paint(0xFF0C1C38))
    c.drawCircle(x, y, 72, paint(col, .9, 2))
    if key == 'A':
        box(x-36, y-26, 72, 46, 6, col, 1, 4)
        box(x-44, y+25, 88, 6, 3, col)
        curve([(x-9,y-3),(x+9,y-3),(x+2,y-10),(x+9,y-3),(x+2,y+4)], col, 3, 1)
    else:
        box(x-20, y-34, 40, 68, 7, col, 1, 4)
        box(x-7, y+24, 14, 3, 1, col)
        if online:
            curve([(x-9,y),(x-2,y+7),(x+10,y-6)], col, 4, 1)
        else:
            for s in (1,-1):
                curve([(x-9,y+9*s),(x+9,y-9*s)], col, 4, 1)
    text(key+"  /  "+(name if online else "Offline"),x,y+117,27,col,1,True,True)


def frame(t):
    c.drawImage(background,0,0)
    if t < 3.5:
        a = smooth(t/.48)*smooth((3.5-t)/.36)
        # Both routes pulse around the same sender. The packet follows the upper path.
        for direction,col in [(-1,mint),(1,blue)]:
            points=[(260+x*14,476+direction*207*math.sin(x*pi/100)) for x in range(101)]
            curve(points,col,4,.78*a)
            for i in (0,50,100):
                x,y=points[i]
                glow(x,y,132,col,.34*a)
                c.drawCircle(x,y,35,paint(col,a,3))
                c.drawCircle(x,y,13,paint(white,a))
            for j in range(26):
                u=min(1,max(0,(t-.08-j/90)/3.1))
                x,y=260+1400*u,476+direction*207*math.sin(u*pi)
                if j==0:
                    glow(x,y,80,col,.82*a)
                c.drawCircle(x,y,11-j*.31,paint(white,a*(1-j/26)))
        box(0,0,W,H,0,0xff020511,.12)
        shade = sk.Paint()
        shade.setShader(sk.GradientShader.MakeLinear([(0,530),(0,1030)],[0x00020511,0xe6020511]))
        c.drawRect(sk.Rect.MakeWH(W,H),shade)
        brand(142,105,.97,a)
        text("SELF-HEALING COMMUNICATION",210,115,28,white,a)
        text("DSA    /    STUDIO",1540,115,28,white,a)
        text("Paighaam-e-Arsal",105,863-30*a,114,white,a,False,True)
        text("One message. More than one route.",112,929,43,mint,a)
        return
    i = max(j for j, chapter in enumerate(chapters) if t >= chapter[0])
    begin, mode, bits, title, subtitle, line1, line2 = chapters[i]
    elapsed = t - begin
    scenario = SCENARIOS[mode]
    route = solve(scenario, bits)
    path = route["path"]
    mesh = mode == "mesh"
    coords = dict(A=(1030,515), B=(1380,250), C=(1380,758), D=(1730,515)) if mesh else dict(A=(1030,340),B=(1380,745),C=(1730,340))
    brand(139,100,.92)
    text("Paighaam-e-Arsal",192,114,39,white,1,False,True)
    text("SIMULATION    /    "+("MESH ROUTING" if mesh else "HYBRID RELAY"),1380,113,25,dim,1,True)
    a = smooth(elapsed/.39)
    c.save()
    c.translate(0,25*(1-a))
    text("0"+str(i+1)+"    /    06",110,309,29,mint,a)
    text(title,108,441,86,white,a,False,True)
    text(subtitle,108,536,82,red if not path else mint,a,False,True)
    text(line1,112,642,36,dim,a)
    text(line2,112,695,36,dim,a)
    badge = ("   →   ".join(path)+"     /     "+str(route["delay"])+" ms") if path else "1 message queued"
    box(110,765,497,90,25,0xff14274a,a)
    text(badge,358,823,33,white,a,True,True)
    c.restore()
    for l,(u,v,delay,k) in enumerate(scenario["links"]):
        x,y = coords[u]
        xx, yy = coords[v]
        active = (u,v) in list(zip(path,path[1:]))
        enabled = bits[k]=='1'
        col = mint if active else dim if enabled else red
        if active:
            for width,alpha in [(30,.055),(15,.11),(5,.95)]:
                c.drawLine(x,y,xx,yy,paint(col,alpha,width))
        else:
            for j in range(0,34,2):
                c.drawLine(x+(xx-x)*j/34,y+(yy-y)*j/34,x+(xx-x)*(j+1)/34,y+(yy-y)*(j+1)/34,paint(col,.48,3))
        label = str(delay)+" ms" if mesh else ["Direct Wi-Fi","Bluetooth","Wi-Fi"][l]
        if not enabled: label = "Off"
        mx,my = (x+xx)/2,(y+yy)/2
        half = 56 if mesh else 98
        box(mx-half,my-25,half*2,50,18,0xff0e203e)
        text(label,mx,my+9,25,col,1,True)
    if path:
        portion = (elapsed/1.44%1)*(len(path)-1)
        for j in range(21,-1,-1):
            p = portion-j*.009
            if p < 0: continue
            k = int(p)
            x,y = coords[path[k]]
            xx,yy = coords[path[k+1]]
            px,py = x+(xx-x)*(p-k),y+(yy-y)*(p-k)
            if not j: glow(px,py,46,mint,.9)
            c.drawCircle(px,py,10-j*.37,paint(white,1-j/22))
    for key,(x,y) in coords.items():
        enabled = not mesh or key not in "BC" or bits["BC".index(key)] == "1"
        device(x,y,key,scenario["names"][key].replace("Relay B","Relay").replace("Relay C","Relay"),enabled,key in path,t)
    box(110,994,1700,5,2,dim,.22)
    box(110,994,1700*(t-3.5)/(duration-3.5),5,2,mint)
    if t > duration-.35:
        box(0,0,W,H,0,0xff060b18,smooth((t-duration+.35)/.35))


if __name__ == "__main__":
    if "--proof" in sys.argv:
        for time in [2,5,9,13,16,20,24]:
            frame(time)
            surface.makeImageSnapshot().resize(960,540).save("proof%d.png" % time, sk.kPNG)
    else:
        output = HERE.parent/"web"/"intro.mp4"
        cmd = ["ffmpeg","-loglevel","error","-y","-f","rawvideo","-pix_fmt","bgra","-s","1920x1080",
               "-r",str(FPS),"-i","-","-vcodec","libx264","-pix_fmt","yuv420p","-crf","17","-preset","fast",
               "-movflags","+faststart",str(output)]
        with subprocess.Popen(cmd,stdin=subprocess.PIPE) as process:
            for index in range(FPS*duration):
                frame(index/FPS)
                process.stdin.write(surface.makeImageSnapshot().tobytes())
        sys.exit(process.returncode)
