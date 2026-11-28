# Eigene Spielpläne für „Zug um Zug“ in MyNotes: Deutschland und Nordrhein-Westfalen.
# Städte liegen an ihren echten Orten (leicht auseinandergeschoben), Strecken und Längen sind von Hand
# entworfen, Farben und Zielkarten werden ausgewogen berechnet. Ausgabe: games/zug-map-deutschland.js, games/zug-map-nrw.js
import json, math, random, sys, heapq
import numpy as np

OUT = "/home/claude/mynotes/games/"
COLORS = ["purple", "white", "blue", "yellow", "orange", "black", "red", "green"]

def pip(pt, poly):
    x, y = pt; inside = False; n = len(poly)
    for i in range(n):
        x0, y0 = poly[i]; x1, y1 = poly[(i + 1) % n]
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0 + 1e-12) + x0: inside = not inside
    return inside

def densify(poly, step, closed=True):
    out = []; pts = poly + ([poly[0]] if closed else [])
    for i in range(len(pts) - 1):
        (x0, y0), (x1, y1) = pts[i], pts[i + 1]
        n = max(1, int(math.hypot(x1 - x0, y1 - y0) / step))
        for k in range(n): out.append((x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n))
    if not closed: out.append(pts[-1])
    return out

def design(spec):
    rnd = random.Random(spec["seed"])
    lat0 = math.radians(spec["lat0"]); kpu = spec["kmPerUnit"]
    lon_min, lat_max = spec["origin"]
    def proj(lon, lat):
        return ((lon - lon_min) * 111.32 * math.cos(lat0) / kpu * spec.get("xStretch", 1), (lat_max - lat) * 110.57 / kpu)
    # Städte und Grenzpunkte
    nodes = {}
    for cid, name, lat, lon, *rest in spec["cities"]:
        x, y = proj(lon, lat); nodes[cid] = dict(id=cid, name=name, x=x, y=y, x0=x, y0=y, exit=None, size=rest[0] if rest else 1)
    for cid, ctry, lat, lon in spec["exits"]:
        x, y = proj(lon, lat); nodes[cid] = dict(id=cid, name=spec["countries"][ctry]["name"], x=x, y=y, x0=x, y0=y, exit=ctry, size=0)
    # auseinanderschieben (Mindestabstand), dabei in der Nähe des echten Orts bleiben
    dmin = spec["dmin"]; ids = list(nodes)
    for it in range(400):
        moved = 0
        for i in range(len(ids)):
            for j in range(i + 1, len(ids)):
                a, b = nodes[ids[i]], nodes[ids[j]]
                dx, dy = b["x"] - a["x"], b["y"] - a["y"]; d = math.hypot(dx, dy) or 1e-6
                if d < dmin:
                    p = (dmin - d) / 2 * 0.6; ux, uy = dx / d, dy / d
                    a["x"] -= ux * p; a["y"] -= uy * p; b["x"] += ux * p; b["y"] += uy * p; moved += 1
        for n in nodes.values():   # zurück zum echten Ort ziehen
            n["x"] += (n["x0"] - n["x"]) * 0.02; n["y"] += (n["y0"] - n["y"]) * 0.02
        if not moved and it > 20: break
    # Ausdehnung und Rand
    m = spec["margin"]
    xs = [n["x"] for n in nodes.values()]; ys = [n["y"] for n in nodes.values()]
    ox, oy = min(xs) - m, min(ys) - m
    for n in nodes.values(): n["x"] -= ox; n["y"] -= oy
    W = round(max(xs) - min(xs) + 2 * m, 1); H = round(max(ys) - min(ys) + 2 * m, 1)
    P = {k: (n["x"], n["y"]) for k, n in nodes.items()}
    gp = lambda lon, lat: (proj(lon, lat)[0] - ox, proj(lon, lat)[1] - oy)
    def geo(poly, closed=True, step=0.15):
        return [[round(x, 2), round(y, 2)] for x, y in (gp(lo, la) for lo, la in densify(poly, step, closed))]
    G = {}
    G["land"] = [geo(p) for p in spec.get("land", [])]
    G["water"] = [geo(p, True, 0.05) for p in spec.get("water", [])]
    G["rivers"] = [geo(p, False, 0.1) for p in spec.get("rivers", [])]
    G["mountains"] = [geo(p, False, 0.1) for p in spec.get("mountains", [])]
    G["hills"] = [geo(p, False, 0.1) for p in spec.get("hills", [])]
    G["borders"] = [geo(p, False, 0.05) for p in spec.get("borders", [])]
    G["home"] = geo(spec["home"], True, 0.05)
    G["deserts"] = []
    G["forests"] = [[*[round(v, 2) for v in gp(lo, la)], round(r * 111 / kpu * 0.8, 2)] for lo, la, r in spec.get("forests", [])]
    G["labels"] = [[n, *[round(v, 2) for v in gp(lo, la)]] for n, lo, la in spec.get("country_labels", [])]
    G["seas"] = [[n, *[round(v, 2) for v in gp(lo, la)]] for n, lo, la in spec.get("seas", [])]
    G["regions"] = [[n, *[round(v, 2) for v in gp(lo, la)]] for n, lo, la in spec.get("regions", [])]
    G["allLand"] = bool(spec.get("all_land"))
    land = [[tuple(p) for p in poly] for poly in G["land"]]; water = [[tuple(p) for p in poly] for poly in G["water"]]
    def on_land(pt):
        if G["allLand"]: return not any(pip(pt, w) for w in water)
        return any(pip(pt, l) for l in land) and not any(pip(pt, w) for w in water)
    # Strecken: Länge aus dem Abstand (falls nicht vorgegeben)
    routes = []
    for r in spec["routes"]:
        a, b = r[0], r[1]; o = r[2] if len(r) > 2 else {}
        d = math.dist(P[a], P[b])
        L = max(1, round((d - 0.62) / 1.12))
        if o.get("len") and o["len"] != L: print("  Länge", a, b, "gewünscht", o["len"], "passt", L, file=sys.stderr)
        if L > spec.get("maxLen", 8): print("  zu lang:", a, b, L, file=sys.stderr)
        routes.append(dict(a=a, b=b, len=L, n=o.get("n", 1), kind=o.get("kind", ""), color=o.get("color"), d=d))
    # Farben ausgewogen verteilen
    total = sum(r["len"] * r["n"] for r in routes)
    g_share = spec.get("gray", 0.22)
    target = {c: total * (1 - g_share) / 8 for c in COLORS}; target["gray"] = total * g_share
    usage = {c: 0 for c in COLORS + ["gray"]}
    at = {k: [] for k in nodes}
    for r in sorted(routes, key=lambda r: (-r["len"], r["a"], r["b"])):
        cols = []
        if r["color"]: cols = r["color"].split("|")
        else:
            for k in range(r["n"]):
                best = None
                for c in COLORS + ["gray"]:
                    if c in cols and c != "gray": continue
                    if c == "gray" and r["kind"].startswith("f") is False and k > 0 and cols and cols[0] != "gray": continue
                    s = (usage[c] + r["len"]) / target[c]
                    s += 0.55 * sum(1 for x in at[r["a"]] + at[r["b"]] if x == c and c != "gray")
                    if r["kind"].startswith("f") and c != "gray": s += 3
                    s += rnd.random() * 0.25
                    if best is None or s < best[0]: best = (s, c)
                cols.append(best[1])
        for c in cols: usage[c] += r["len"]; at[r["a"]].append(c); at[r["b"]].append(c)
        r["cols"] = "|".join(cols)
    # Strecken biegen, wenn sie über fremde Städte oder Wasser laufen
    out = []
    for r in routes:
        a, b, L, kind = r["a"], r["b"], r["len"], r["kind"]
        A, B = P[a], P[b]
        mx, my = (A[0] + B[0]) / 2, (A[1] + B[1]) / 2
        dx, dy = B[0] - A[0], B[1] - A[1]; d = math.hypot(dx, dy); nx, ny = -dy / d, dx / d
        best = None
        for off in [0, 0.3, -0.3, 0.6, -0.6, 0.95, -0.95, 1.4, -1.4, 2.0, -2.0]:
            if abs(off) > 0.4 * L + 0.4: continue
            cx, cy = mx + nx * off * 2, my + ny * off * 2
            pen = abs(off) * 0.6
            for i in range(1, 24):
                t = i / 24; u = 1 - t
                x = u * u * A[0] + 2 * u * t * cx + t * t * B[0]; y = u * u * A[1] + 2 * u * t * cy + t * t * B[1]
                for k, (qx, qy) in P.items():
                    if k in (a, b): continue
                    dd = math.hypot(qx - x, qy - y)
                    if dd < 0.72: pen += (0.72 - dd) * 12
                lnd = on_land((x, y))
                if kind.startswith("f"):
                    if lnd and 0.2 < t < 0.8: pen += 0.6
                elif not lnd: pen += 0.9
            if best is None or pen < best[0] - 1e-9: best = (pen, off, cx, cy)
        via = None if best[1] == 0 else [round(best[2], 2), round(best[3], 2)]
        out.append([a, b, L, r["cols"], kind] + ([via] if via else []))
    # Kreuzungen melden
    def curve(r):
        a, b = r[0], r[1]; A, B = P[a], P[b]; c = r[5] if len(r) > 5 else ((A[0] + B[0]) / 2, (A[1] + B[1]) / 2)
        return [((1 - t) ** 2 * A[0] + 2 * (1 - t) * t * c[0] + t * t * B[0], (1 - t) ** 2 * A[1] + 2 * (1 - t) * t * c[1] + t * t * B[1]) for t in [i / 16 for i in range(17)]]
    def inter(p1, p2, p3, p4):
        d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0])
        if abs(d) < 1e-9: return False
        t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d
        u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d
        return 0.02 < t < 0.98 and 0.02 < u < 0.98
    cs = [curve(r) for r in out]
    for i in range(len(out)):
        for j in range(i + 1, len(out)):
            if {out[i][0], out[i][1]} & {out[j][0], out[j][1]}: continue
            if any(inter(cs[i][k], cs[i][k + 1], cs[j][m], cs[j][m + 1]) for k in range(16) for m in range(16)):
                print("  Kreuzung:", out[i][0], out[i][1], "x", out[j][0], out[j][1], file=sys.stderr)
    # kürzeste Wege (in Waggons) für die Zielkarten
    adj = {k: [] for k in nodes}
    for a, b, L, *_ in out: adj[a].append((b, L)); adj[b].append((a, L))
    def dij(s):
        dist = {s: 0}; pq = [(0, s)]
        while pq:
            d, u = heapq.heappop(pq)
            if d > dist[u]: continue
            if nodes[u]["exit"] and u != s: continue   # Grenzpunkte sind Sackgassen
            for v, w in adj[u]:
                if d + w < dist.get(v, 1e9): dist[v] = d + w; heapq.heappush(pq, (d + w, v))
        return dist
    cities = [k for k in nodes if not nodes[k]["exit"]]
    D = {c: dij(c) for c in cities}
    count = {c: 0 for c in cities}
    def pick(lo, hi, n, bonus=0):
        cand = [(a, b, D[a][b]) for i, a in enumerate(cities) for b in cities[i + 1:] if b in D[a] and lo <= D[a][b] <= hi]
        chosen = []; used = set()
        buckets = {}
        for c in cand: buckets.setdefault(c[2], []).append(c)
        keys = sorted(buckets)
        while len(chosen) < n and any(buckets[k] for k in keys):
            for k in keys:
                if len(chosen) >= n: break
                lst = [c for c in buckets[k] if (c[0], c[1]) not in used]
                if not lst: continue
                lst.sort(key=lambda c: count[c[0]] + count[c[1]] + rnd.random() * 1.5)
                a, b, d = lst[0]; used.add((a, b)); buckets[k].remove(lst[0])
                count[a] += 1; count[b] += 1
                chosen.append(dict(a=a, b=b, pts=d + bonus))
        return chosen
    tickets = []
    for t in spec["tickets"]:
        if t["kind"] == "pair": tickets += [dict(x, long=t.get("long", False)) for x in pick(t["lo"], t["hi"], t["n"], t.get("bonus", 0))]
    # Länder-Ziele
    cdist = lambda c, ctry: min((D[c].get(e, 1e9) for e in nodes if nodes[e]["exit"] == ctry), default=1e9)
    for t in spec["tickets"]:
        if t["kind"] == "country":   # Stadt -> ein Land
            cand = [(c, k, cdist(c, k)) for c in cities for k in spec["countries"] if t["lo"] <= cdist(c, k) <= t["hi"]]
            rnd.shuffle(cand); cand.sort(key=lambda x: count[x[0]])
            used = set(); n = 0
            for c, k, d in cand:
                if n >= t["n"] or c in used or k in [x for x in used]: continue
                used.add(c); used.add(k); count[c] += 1; n += 1
                tickets.append(dict(a=c, alts=[["@" + k, d + t.get("bonus", 1)]], long=d + t.get("bonus", 1) >= t.get("longFrom", 99)))
        if t["kind"] == "multi":     # Stadt -> mehrere Länder (bester Wert zählt)
            cand = [c for c in cities]; rnd.shuffle(cand); cand.sort(key=lambda c: count[c])
            for c in cand[:t["n"]]:
                ks = sorted(spec["countries"], key=lambda k: cdist(c, k))
                sel = [ks[0], ks[len(ks) // 2], ks[-1]]
                alts = [["@" + k, max(2, cdist(c, k) + 1)] for k in dict.fromkeys(sel)]
                tickets.append(dict(a=c, alts=alts)); count[c] += 1
        if t["kind"] == "region":    # Land -> mehrere Länder
            ks = list(spec["countries"])
            for i, k in enumerate(ks[: t["n"]]):
                others = [o for o in ks if o != k]
                dd = {o: min((dij(e).get(f, 1e9) for e in nodes if nodes[e]["exit"] == k for f in nodes if nodes[f]["exit"] == o), default=1e9) for o in others}
                sel = sorted(others, key=lambda o: dd[o])
                sel = [sel[0], sel[len(sel) // 2], sel[-1]]
                tickets.append(dict(a="@" + k, alts=[["@" + o, dd[o] + 2] for o in dict.fromkeys(sel)]))
    # Namen platzieren
    cand = [(0, 1), (0, -1), (1, 0), (-1, 0), (1, 0.6), (-1, 0.6), (1, -0.6), (-1, -0.6)]
    samples = []
    for a, b, L, cols, kind, *v in out:
        A, B = P[a], P[b]; c = v[0] if v else ((A[0] + B[0]) / 2, (A[1] + B[1]) / 2)
        for i in range(1, 30):
            t = i / 30; u = 1 - t
            samples.append((u * u * A[0] + 2 * u * t * c[0] + t * t * B[0], u * u * A[1] + 2 * u * t * c[1] + t * t * B[1]))
    boxes = []; label = {}
    for k in sorted(nodes, key=lambda k: -len(adj[k])):
        x, y = P[k]; name = nodes[k]["name"]
        sc = 0.85 if nodes[k]["exit"] else 1
        w = (0.19 * len(name) + 0.35) * sc; h = 0.48 * sc
        best = None
        for (cx, cy) in cand:
            bx = x + cx * (0.33 + w / 2 + 0.07) if cx else x
            by = y + cy * (0.33 + 0.36) if cy else y
            box = (bx - w / 2, by - h / 2, bx + w / 2, by + h / 2)
            pen = sum(1 for (sx, sy) in samples if box[0] - 0.1 < sx < box[2] + 0.1 and box[1] - 0.1 < sy < box[3] + 0.1)
            pen += sum(25 for (qk, (qx, qy)) in P.items() if qk != k and box[0] - 0.35 < qx < box[2] + 0.35 and box[1] - 0.35 < qy < box[3] + 0.35)
            pen += sum(30 for b2 in boxes if not (box[2] < b2[0] or box[0] > b2[2] or box[3] < b2[1] or box[1] > b2[3]))
            if box[0] < 0.2 or box[2] > W - 0.2 or box[1] < 0.2 or box[3] > H - 0.2: pen += 40
            pen += 0 if (cx, cy) == (0, 1) else 0.5
            if best is None or pen < best[0]: best = (pen, (cx, cy), box)
        label[k] = list(best[1]); boxes.append(best[2])
    def free_spot(w, h, avoid):
        bestp = None
        for gx in np.arange(w / 2 + 0.4, W - w / 2 - 0.4, 0.5):
            for gy in np.arange(h / 2 + 0.4, H - h / 2 - 0.4, 0.5):
                box = (gx - w / 2, gy - h / 2, gx + w / 2, gy + h / 2)
                pen = sum(1 for (sx, sy) in samples if box[0] - 0.3 < sx < box[2] + 0.3 and box[1] - 0.3 < sy < box[3] + 0.3)
                pen += sum(20 for (qx, qy) in P.values() if box[0] - 0.6 < qx < box[2] + 0.6 and box[1] - 0.6 < qy < box[3] + 0.6)
                pen += sum(8 for b2 in boxes + avoid if not (box[2] < b2[0] or box[0] > b2[2] or box[3] < b2[1] or box[1] > b2[3]))
                if bestp is None or pen < bestp[0]: bestp = (pen, gx, gy, box)
        return bestp
    for reg in G["regions"]:   # Landschaftsnamen an eine freie Stelle in der Nähe
        n, x0, y0 = reg; w = 0.26 * len(n) + 0.3
        best = None
        for dx in np.arange(-2.5, 2.51, 0.25):
            for dy in np.arange(-2.0, 2.01, 0.25):
                x, y = x0 + dx, y0 + dy; box = (x - w / 2, y - 0.3, x + w / 2, y + 0.3)
                pen = sum(1 for (sx, sy) in samples if box[0] < sx < box[2] and box[1] < sy < box[3])
                pen += sum(6 for (qx, qy) in P.values() if box[0] - 0.4 < qx < box[2] + 0.4 and box[1] - 0.5 < qy < box[3] + 0.5)
                pen += sum(6 for b2 in boxes if not (box[2] < b2[0] or box[0] > b2[2] or box[3] < b2[1] or box[1] > b2[3]))
                pen += math.hypot(dx, dy) * 0.4
                if best is None or pen < best[0]: best = (pen, x, y)
        reg[1], reg[2] = round(float(best[1]), 2), round(float(best[2]), 2)
    lab = []
    for n, x, y in G["seas"] + G["regions"] + G["labels"]:
        w = 0.24 * len(n) + 0.4; lab.append((x - w / 2, y - 0.4, x + w / 2, y + 0.4))
    cart = free_spot(7.4, 2.2, lab)
    comp = free_spot(3.4, 3.4, [cart[3]] + lab)
    # Fahrgäste: Startverteilung (Anzahl je Stadt)
    pax = None
    if spec.get("paxTotal"):   # große Städte bekommen mehrere, dazu zufällig kleine Städte – zusammen genau paxTotal
        big = {k: n["size"] for k, n in nodes.items() if n["size"] > 1}
        small = sorted(k for k, n in nodes.items() if n["size"] == 1)
        rp = random.Random(spec["seed"] + 7); rp.shuffle(small)
        rest = spec["paxTotal"] - sum(big.values())
        pax = dict(big); pax.update({k: 1 for k in small[:rest]})
        pax = {k: pax[k] for k in nodes if k in pax}
        print("  Fahrgäste:", sum(pax.values()), "in", len(pax), "Städten", file=sys.stderr)
    data = dict(id=spec["id"], W=W, H=H, players=spec["players"], doubleMin=spec["doubleMin"],
                cities=[[k, n["name"], round(n["x"], 2), round(n["y"], 2)] + ([n["exit"]] if n["exit"] else []) for k, n in nodes.items()],
                routes=out, tickets=tickets, labelPos=label, geo=G, pax=pax,
                countries=spec["countries"],
                cartouche=[round(float(cart[1]), 2), round(float(cart[2]), 2)], compass=[round(float(comp[1]), 2), round(float(comp[2]), 2), 1.5])
    lens = [r[2] for r in out]
    print(spec["id"], "W", W, "H", H, "Städte", len(cities), "Grenzpunkte", len(nodes) - len(cities), "Strecken", len(out),
          "Waggons gesamt", sum(r[2] * len(r[3].split("|")) for r in out), "Längen", {L: lens.count(L) for L in sorted(set(lens))},
          "Ziele", len(tickets), "lang", sum(1 for t in tickets if t.get("long")), "Kart.", cart[0], "Komp.", comp[0], file=sys.stderr)
    cl = sorted(count.items(), key=lambda x: x[1])
    print("  seltenste Zielstädte:", cl[:6], file=sys.stderr)
    usage_s = {c: usage[c] for c in usage}
    print("  Farben:", usage_s, file=sys.stderr)
    return data

# =============================================================================================
# Deutschland
# =============================================================================================
DE = dict(
    id="deutschland", seed=1902, paxTotal=60, lat0=51.2, kmPerUnit=25.5, xStretch=1.22, origin=(5.2, 55.4), dmin=1.55, margin=1.4, players=[2, 5], doubleMin=4, gray=0.2, maxLen=7,
    countries={
        "DK": {"name": "Dänemark", "short": "DK", "color": "#c8102e"}, "NL": {"name": "Niederlande", "short": "NL", "color": "#e07b1f"},
        "BE": {"name": "Belgien", "short": "B", "color": "#b8960c"}, "LU": {"name": "Luxemburg", "short": "L", "color": "#4aa3d8"},
        "FR": {"name": "Frankreich", "short": "F", "color": "#2f5fa8"}, "CH": {"name": "Schweiz", "short": "CH", "color": "#d8352a"},
        "AT": {"name": "Österreich", "short": "A", "color": "#a52a2a"}, "CZ": {"name": "Tschechien", "short": "CZ", "color": "#3b6aa0"},
        "PL": {"name": "Polen", "short": "PL", "color": "#c0392b"}},
    cities=[
        ("FLE", "Flensburg", 54.78, 9.44, 1), ("KIE", "Kiel", 54.32, 10.13, 1), ("LUB", "Lübeck", 53.87, 10.69, 1), ("HAM", "Hamburg", 53.55, 9.99, 3),
        ("BHV", "Bremerhaven", 53.54, 8.58, 1), ("EMD", "Emden", 53.37, 7.21, 1), ("OLD", "Oldenburg", 53.14, 8.21, 1), ("BRE", "Bremen", 53.08, 8.80, 2),
        ("ROS", "Rostock", 54.09, 12.10, 1), ("STR", "Stralsund", 54.31, 13.09, 1), ("SWN", "Schwerin", 53.63, 11.41, 1), ("WIT", "Wittenberge", 53.00, 11.75, 1), ("NBB", "Neubrandenburg", 53.56, 13.26, 1),
        ("OSN", "Osnabrück", 52.28, 8.05, 1), ("MUE", "Münster", 51.96, 7.63, 1), ("HAN", "Hannover", 52.37, 9.73, 2), ("BRA", "Braunschweig", 52.27, 10.52, 1),
        ("MAG", "Magdeburg", 52.12, 11.63, 1), ("BER", "Berlin", 52.52, 13.40, 4), ("FFO", "Frankfurt (Oder)", 52.35, 14.55, 1), ("COT", "Cottbus", 51.76, 14.33, 1),
        ("ESS", "Essen", 51.46, 7.01, 2), ("DOR", "Dortmund", 51.51, 7.47, 2), ("DUS", "Düsseldorf", 51.23, 6.78, 2), ("KOE", "Köln", 50.94, 6.96, 3),
        ("AAC", "Aachen", 50.78, 6.08, 1), ("KOB", "Koblenz", 50.36, 7.59, 1), ("BIE", "Bielefeld", 52.03, 8.53, 1), ("KAS", "Kassel", 51.31, 9.48, 1),
        ("GOE", "Göttingen", 51.54, 9.93, 1), ("HAL", "Halle", 51.48, 11.97, 1), ("LEI", "Leipzig", 51.34, 12.37, 2), ("DRE", "Dresden", 51.05, 13.74, 2),
        ("CHE", "Chemnitz", 50.83, 12.92, 1), ("ERF", "Erfurt", 50.98, 11.03, 1), ("FUL", "Fulda", 50.55, 9.68, 1), ("SIE", "Siegen", 50.87, 8.02, 1),
        ("FRA", "Frankfurt", 50.11, 8.68, 3), ("MAI", "Mainz", 49.99, 8.25, 1), ("TRI", "Trier", 49.75, 6.64, 1), ("SAA", "Saarbrücken", 49.24, 6.99, 1),
        ("MAN", "Mannheim", 49.49, 8.47, 2), ("KAR", "Karlsruhe", 49.01, 8.40, 1), ("STU", "Stuttgart", 48.78, 9.18, 2), ("FRE", "Freiburg", 47.99, 7.85, 1),
        ("KON", "Konstanz", 47.66, 9.18, 1), ("ULM", "Ulm", 48.40, 9.99, 1), ("WUE", "Würzburg", 49.79, 9.95, 1), ("NUE", "Nürnberg", 49.45, 11.08, 2),
        ("BAM", "Bamberg", 49.89, 10.89, 1), ("HOF", "Hof", 50.31, 11.92, 1), ("REG", "Regensburg", 49.01, 12.10, 1), ("AUG", "Augsburg", 48.37, 10.90, 1),
        ("MUC", "München", 48.14, 11.58, 3), ("ING", "Ingolstadt", 48.77, 11.43, 1), ("PAS", "Passau", 48.57, 13.43, 1), ("ROH", "Rosenheim", 47.86, 12.12, 1),
        ("KEM", "Kempten", 47.73, 10.31, 1), ("LIN", "Lindau", 47.55, 9.68, 1), ("GAP", "Garmisch", 47.49, 11.10, 1)],
    exits=[("DK1", "DK", 55.12, 9.30), ("DK2", "DK", 54.75, 11.45), ("NL1", "NL", 53.28, 6.65), ("NL2", "NL", 52.30, 6.70), ("NL3", "NL", 51.40, 6.05),
           ("BE1", "BE", 50.68, 5.75), ("LU1", "LU", 49.62, 6.12), ("FR1", "FR", 49.12, 6.55), ("FR2", "FR", 48.55, 7.55), ("CH1", "CH", 47.52, 7.55),
           ("CH2", "CH", 47.55, 8.75), ("AT1", "AT", 47.38, 9.85), ("AT4", "AT", 47.20, 11.30), ("AT2", "AT", 47.70, 13.05), ("AT3", "AT", 48.30, 14.05),
           ("CZ2", "CZ", 49.55, 12.95), ("CZ3", "CZ", 50.10, 12.45), ("CZ1", "CZ", 50.62, 14.15), ("PL3", "PL", 51.15, 15.15), ("PL2", "PL", 52.30, 15.05),
           ("PL1", "PL", 53.43, 14.55)],
    routes=[
        ("FLE", "DK1"), ("FLE", "KIE"), ("FLE", "HAM"), ("KIE", "HAM", {"n": 2}), ("KIE", "LUB"), ("LUB", "DK2"), ("LUB", "HAM", {"n": 2}), ("LUB", "SWN"),
        ("HAM", "BHV"), ("HAM", "BRE", {"n": 2}), ("HAM", "HAN", {"n": 2}), ("HAM", "SWN"), ("HAM", "WIT", {"n": 2}), ("WIT", "BER", {"n": 2}), ("SWN", "WIT"), ("WIT", "MAG"),
        ("BHV", "BRE"), ("BHV", "OLD"), ("OLD", "BRE"), ("OLD", "EMD"), ("EMD", "NL1"), ("EMD", "OSN"), ("OLD", "OSN"),
        ("BRE", "OSN", {"n": 2}), ("BRE", "HAN"), ("SWN", "ROS"), ("ROS", "STR"), ("STR", "NBB"), ("ROS", "NBB"), ("NBB", "BER"), ("NBB", "PL1"),
        ("STR", "PL1"), ("BER", "PL1"),
        ("BER", "FFO", {"n": 2}), ("FFO", "PL2"), ("BER", "COT"), ("FFO", "COT"), ("COT", "PL3"), ("COT", "DRE"), ("BER", "MAG", {"n": 2}), ("BER", "LEI", {"n": 2}),
        ("MAG", "HAN"), ("MAG", "BRA"), ("BRA", "HAN", {"n": 2}), ("MAG", "HAL"), ("HAL", "LEI"), ("LEI", "DRE", {"n": 2}), ("LEI", "CHE"), ("CHE", "DRE"),
        ("DRE", "CZ1"), ("DRE", "PL3"), ("CHE", "HOF"), ("HAL", "ERF"), ("LEI", "ERF"), ("ERF", "KAS"), ("ERF", "FUL"), ("ERF", "BAM"), ("ERF", "HOF"),
        ("HOF", "CZ3"), ("HOF", "NUE"), ("HOF", "BAM"), ("BRA", "GOE"), ("HAN", "GOE", {"n": 2}), ("GOE", "KAS"), ("HAN", "BIE", {"n": 2}), ("BIE", "OSN"), ("OSN", "MUE"),
        ("MUE", "NL2"), ("OSN", "NL2"), ("MUE", "DOR", {"n": 2}), ("BIE", "DOR"), ("BIE", "KAS"), ("KAS", "DOR"), ("KAS", "FUL", {"n": 2}), ("KAS", "SIE"),
        ("DOR", "ESS", {"n": 2}), ("ESS", "DUS", {"n": 2}), ("ESS", "MUE"), ("DUS", "NL3"), ("ESS", "NL3"), ("DUS", "KOE", {"n": 3}), ("KOE", "AAC", {"n": 2}), ("AAC", "BE1"), ("AAC", "NL3"),
        ("KOE", "KOB", {"n": 2}), ("KOE", "SIE"), ("DOR", "SIE"), ("SIE", "FRA"), ("KOE", "FRA"), ("KOB", "TRI"), ("AAC", "TRI"), ("TRI", "LU1"), ("TRI", "SAA"),
        ("KOB", "MAI", {"n": 2}), ("MAI", "FRA", {"n": 2}), ("MAI", "SAA"), ("MAI", "MAN"), ("SAA", "FR1"), ("SAA", "MAN"), ("FRA", "FUL", {"n": 2}),
        ("FRA", "WUE", {"n": 2}), ("FRA", "MAN", {"n": 2}), ("MAN", "KAR", {"n": 2}), ("MAN", "STU"), ("KAR", "STU", {"n": 2}), ("KAR", "FR2"), ("KAR", "FRE"), ("FRE", "FR2"),
        ("FRE", "CH1"), ("FRE", "KON"), ("KON", "CH2"), ("KON", "LIN"), ("KON", "STU"), ("STU", "ULM", {"n": 2}), ("ULM", "AUG", {"n": 2}), ("ULM", "KEM"),
        ("ULM", "LIN"), ("KEM", "LIN"), ("LIN", "AT1"), ("KEM", "GAP"), ("KEM", "AUG"), ("AUG", "MUC", {"n": 2}), ("MUC", "GAP"), ("GAP", "AT4"),
        ("MUC", "ROH"), ("ROH", "AT2"), ("ROH", "PAS"), ("MUC", "ING"), ("ING", "NUE"), ("ING", "REG"), ("REG", "PAS"), ("PAS", "AT3"), ("REG", "CZ2"),
        ("REG", "NUE"), ("MUC", "REG"), ("NUE", "WUE"), ("NUE", "BAM"), ("BAM", "WUE"), ("WUE", "FUL"), ("NUE", "STU"), ("NUE", "AUG"),
        ("WUE", "STU"), ("SIE", "FUL")],
    tickets=[dict(kind="pair", lo=4, hi=11, n=42), dict(kind="pair", lo=12, hi=22, n=26, long=True), dict(kind="country", lo=4, hi=16, n=16, bonus=1, longFrom=12)],
    land=[[(-5, 62), (-5, 50), (2.5, 51.1), (3.4, 51.4), (4.0, 51.9), (4.5, 52.3), (4.7, 52.9), (5.1, 53.3), (5.8, 53.42), (6.8, 53.42), (7.1, 53.65), (7.8, 53.72), (8.1, 53.48),
           (8.3, 53.6), (8.55, 53.52), (8.62, 53.85), (9.0, 53.88), (8.85, 54.05), (8.85, 54.45), (8.6, 54.9), (8.65, 55.4), (8.1, 55.55), (8.15, 56.0), (8.1, 56.6), (8.6, 57.1),
           (9.5, 57.15), (10.6, 57.75), (10.5, 57.2), (10.3, 56.6), (10.9, 56.4), (10.2, 56.0), (9.95, 55.65), (9.75, 55.3), (9.7, 55.0), (9.85, 54.85), (10.0, 54.62), (10.2, 54.45),
           (10.85, 54.35), (11.08, 54.2), (10.88, 54.0), (11.5, 54.0), (12.0, 54.18), (12.5, 54.45), (13.1, 54.38), (13.4, 54.2), (13.8, 54.1), (14.2, 53.95), (14.6, 53.92),
           (15.5, 54.15), (16.5, 54.55), (18.0, 54.8), (22, 54.9), (22, 45), (-5, 45)]],
    islands=[],
    water=[[(13.15, 54.25), (13.35, 54.15), (13.7, 54.3), (13.55, 54.6), (13.25, 54.65), (13.1, 54.45)][::-1]],
    home=[(7.2, 53.25), (7.05, 52.65), (6.7, 52.6), (6.7, 52.45), (7.05, 52.22), (6.75, 52.12), (6.75, 51.9), (6.15, 51.85), (5.98, 51.75), (6.2, 51.5), (6.08, 51.2),
          (6.05, 50.95), (5.97, 50.78), (6.15, 50.55), (6.4, 50.33), (6.13, 50.1), (6.5, 49.8), (6.37, 49.5), (6.6, 49.4), (7.0, 49.15), (7.4, 49.17), (7.7, 49.05),
          (8.1, 48.95), (7.8, 48.5), (7.6, 48.0), (7.55, 47.6), (7.7, 47.55), (8.3, 47.6), (8.6, 47.75), (9.0, 47.67), (9.6, 47.55), (9.95, 47.55), (10.2, 47.3), (10.5, 47.5),
          (10.9, 47.48), (11.2, 47.4), (11.6, 47.58), (12.2, 47.6), (12.8, 47.5), (13.0, 47.5), (12.95, 47.95), (12.75, 48.1), (13.0, 48.3), (13.45, 48.55), (13.8, 48.75),
          (13.4, 49.0), (13.0, 49.3), (12.6, 49.55), (12.45, 49.85), (12.1, 50.2), (12.25, 50.3), (12.5, 50.4), (13.0, 50.5), (13.55, 50.7), (14.3, 50.9), (14.8, 50.85),
          (15.0, 51.1), (14.75, 51.6), (14.6, 51.85), (14.75, 52.1), (14.55, 52.55), (14.15, 52.85), (14.4, 53.25), (14.25, 53.7), (14.2, 53.92), (13.8, 54.1), (13.4, 54.2),
          (13.1, 54.38), (12.5, 54.45), (12.0, 54.18), (11.5, 54.0), (10.88, 54.0), (11.08, 54.2), (10.85, 54.35), (10.2, 54.45), (10.0, 54.62), (9.85, 54.82), (9.4, 54.83),
          (8.65, 54.9), (8.6, 54.45), (8.85, 54.05), (9.0, 53.88), (8.62, 53.85), (8.55, 53.52), (8.3, 53.6), (8.1, 53.48), (7.8, 53.72), (7.1, 53.65)],
    lakes=None,
    rivers=[[(9.6, 47.6), (8.6, 47.62), (7.6, 47.58), (7.6, 48.2), (8.0, 48.9), (8.45, 49.45), (8.35, 49.95), (7.9, 50.05), (7.6, 50.35), (7.15, 50.75), (6.95, 50.95), (6.75, 51.3), (6.6, 51.7), (6.1, 51.85), (5.5, 51.9)],
            [(14.2, 50.75), (13.7, 51.05), (13.0, 51.6), (12.3, 51.85), (11.75, 52.0), (11.65, 52.15), (11.9, 52.6), (11.5, 53.0), (10.6, 53.4), (10.0, 53.55), (9.4, 53.65), (8.9, 53.88)],
            [(8.5, 47.95), (9.2, 48.1), (9.99, 48.4), (10.9, 48.7), (11.5, 48.75), (12.1, 49.01), (12.9, 48.8), (13.45, 48.57), (14.3, 48.3)],
            [(11.6, 50.05), (10.9, 49.9), (10.2, 50.0), (9.95, 49.8), (9.5, 49.75), (9.15, 50.0), (8.68, 50.1), (8.27, 50.0)],
            [(9.65, 51.4), (9.45, 51.7), (9.2, 52.0), (9.0, 52.3), (9.2, 52.7), (8.8, 53.08), (8.55, 53.52)], [(15.0, 51.1), (14.7, 51.9), (14.55, 52.35), (14.4, 52.9), (14.5, 53.4)],
            [(6.1, 49.5), (6.6, 49.75), (7.0, 50.0), (7.6, 50.36)], [(8.55, 48.2), (9.2, 48.7), (9.2, 49.1), (8.7, 49.4), (8.47, 49.5)], [(8.6, 51.8), (7.6, 52.1), (7.3, 52.6), (7.2, 53.25)],
            [(11.9, 50.3), (11.6, 50.9), (11.97, 51.48), (11.85, 51.95)], [(14.6, 51.0), (14.35, 51.75), (13.4, 52.5), (12.95, 52.4), (12.35, 52.6), (12.0, 52.85)],
            [(11.3, 47.4), (11.58, 48.1), (12.15, 48.55), (12.8, 48.8)], [(12.1, 47.8), (12.5, 48.25), (13.45, 48.57)], [(10.7, 47.6), (10.9, 48.35), (10.9, 48.7)],
            [(7.6, 51.4), (7.2, 51.42), (6.75, 51.43)], [(8.9, 51.75), (8.0, 51.68), (6.62, 51.65)]],
    mountains=[[(9.8, 47.42), (10.5, 47.38), (11.0, 47.4), (11.6, 47.48), (12.2, 47.58), (12.9, 47.52)], [(7.9, 47.8), (8.15, 48.2), (8.35, 48.6)],
               [(10.4, 51.75), (10.7, 51.8)], [(12.4, 50.42), (12.9, 50.52), (13.5, 50.66)], [(12.8, 49.2), (13.2, 49.0), (13.6, 48.8)]],
    hills=[[(8.8, 48.2), (9.4, 48.45), (10.0, 48.65)], [(10.3, 50.85), (10.7, 50.65), (11.1, 50.52)], [(9.85, 50.52), (10.05, 50.4)], [(11.8, 50.08), (12.0, 50.02)],
           [(6.5, 50.35), (6.9, 50.3), (7.2, 50.25)], [(7.0, 49.75), (7.5, 49.95)], [(8.0, 50.22), (8.5, 50.3)], [(7.8, 51.22), (8.4, 51.2)], [(9.1, 50.52), (9.3, 50.5)],
           [(8.8, 49.65), (9.0, 49.5)], [(7.8, 49.35), (7.9, 49.15)], [(8.0, 52.15), (8.6, 51.95)], [(14.4, 50.95), (14.7, 50.9)]],
    borders=[[(7.55, 47.6), (7.55, 47.2)], [(8.6, 47.75), (8.7, 47.5)], [(9.95, 47.55), (9.8, 47.3)], [(13.0, 47.5), (13.6, 47.6)], [(13.8, 48.75), (14.3, 48.6)],
             [(14.8, 50.85), (15.3, 50.75)], [(6.13, 50.1), (5.9, 50.2)], [(6.5, 49.8), (6.0, 49.5)], [(6.37, 49.5), (6.0, 49.45)], [(5.97, 50.78), (5.7, 50.9)],
             [(9.85, 54.82), (10.0, 55.2)], [(14.25, 53.7), (14.6, 53.5)]],
    forests=[(8.15, 48.3, 0.45), (10.0, 51.0, 0.35), (12.7, 49.2, 0.4), (10.5, 51.75, 0.2), (11.0, 50.6, 0.3), (8.2, 51.15, 0.3), (7.0, 50.3, 0.35), (13.9, 52.0, 0.35),
             (9.5, 50.4, 0.3), (8.7, 49.6, 0.25), (7.8, 49.35, 0.3), (13.6, 51.2, 0.25), (10.4, 52.9, 0.35), (12.6, 53.3, 0.35), (11.5, 49.8, 0.3), (10.2, 48.0, 0.25)],
    country_labels=[("DÄNEMARK", 9.5, 55.25), ("NIEDERLANDE", 5.75, 52.55), ("BELGIEN", 5.45, 50.4), ("FRANKREICH", 6.6, 48.6), ("SCHWEIZ", 8.4, 47.35),
                    ("ÖSTERREICH", 12.3, 47.25), ("TSCHECHIEN", 13.7, 49.85), ("POLEN", 15.3, 52.0)],
    seas=[("Nordsee", 7.3, 54.4), ("Ostsee", 12.9, 54.85)],
    regions=[],
)
DE["water"] = [[(9.0, 47.82), (9.2, 47.71), (9.4, 47.61), (9.55, 47.53), (9.75, 47.52), (9.68, 47.6), (9.4, 47.69), (9.2, 47.79), (9.05, 47.85)],
               [(12.6, 53.55), (12.75, 53.5), (12.8, 53.38), (12.65, 53.4)], [(12.38, 47.9), (12.48, 47.89), (12.45, 47.83), (12.36, 47.85)],
               [(11.25, 47.95), (11.35, 47.95), (11.33, 47.83), (11.27, 47.85)], [(9.28, 52.49), (9.38, 52.49), (9.36, 52.43), (9.28, 52.44)]]
DE["land"] += [[(13.15, 54.25), (13.35, 54.15), (13.7, 54.3), (13.55, 54.6), (13.25, 54.65), (13.1, 54.45)], [(11.0, 54.4), (11.3, 54.5), (11.25, 54.38), (11.05, 54.36)],
               [(10.9, 55.2), (12.3, 55.0), (12.6, 55.6), (12.5, 56.1), (11.8, 55.95), (10.95, 55.8)], [(9.8, 55.5), (10.7, 55.6), (10.8, 55.2), (10.2, 55.0)],
               [(11.1, 54.85), (11.9, 54.6), (12.15, 54.85), (11.5, 54.95)], [(14.2, 53.95), (14.0, 54.1), (13.8, 54.15), (14.3, 54.0)]]
DE["water"] = DE["water"]

# =============================================================================================
# Nordrhein-Westfalen
# =============================================================================================
NRW = dict(
    id="nrw", seed=1946, lat0=51.5, kmPerUnit=7.4, origin=(5.6, 52.65), dmin=1.8, margin=1.3, players=[2, 4], doubleMin=4, gray=0.22, maxLen=8, all_land=True,
    countries={
        "NL": {"name": "Niederlande", "short": "NL", "color": "#e07b1f"}, "BE": {"name": "Belgien", "short": "B", "color": "#b8960c"},
        "NI": {"name": "Niedersachsen", "short": "NI", "color": "#b03a2e"}, "HE": {"name": "Hessen", "short": "HE", "color": "#2e6fb0"},
        "RP": {"name": "Rheinland-Pfalz", "short": "RP", "color": "#5f8d2f"}},
    cities=[
        ("KLE", "Kleve", 51.79, 6.14), ("WES", "Wesel", 51.66, 6.62), ("BOC", "Bocholt", 51.84, 6.62), ("GRO", "Gronau", 52.21, 7.02), ("RHE", "Rheine", 52.28, 7.44),
        ("COE", "Coesfeld", 51.95, 7.17), ("MUE", "Münster", 51.96, 7.63, 2), ("DUI", "Duisburg", 51.43, 6.76, 1), ("ESS", "Essen", 51.46, 7.01, 1), ("GEL", "Gelsenkirchen", 51.52, 7.10),
        ("BOC2", "Bochum", 51.48, 7.22), ("DOR", "Dortmund", 51.51, 7.47, 1), ("REC", "Recklinghausen", 51.61, 7.20), ("HAM", "Hamm", 51.68, 7.82), ("HAG", "Hagen", 51.36, 7.47),
        ("WUP", "Wuppertal", 51.26, 7.15), ("DUS", "Düsseldorf", 51.23, 6.78, 2), ("KRE", "Krefeld", 51.34, 6.56), ("MGL", "Mönchengladbach", 51.19, 6.44), ("KOE", "Köln", 50.94, 6.96, 2),
        ("BON", "Bonn", 50.73, 7.10), ("AAC", "Aachen", 50.78, 6.08), ("DUE", "Düren", 50.80, 6.48), ("EUS", "Euskirchen", 50.66, 6.79), ("GUM", "Gummersbach", 51.03, 7.56),
        ("SIE", "Siegen", 50.87, 8.02), ("OLP", "Olpe", 51.03, 7.85), ("LUE", "Lüdenscheid", 51.22, 7.63), ("ARN", "Arnsberg", 51.40, 8.06), ("MES", "Meschede", 51.35, 8.28),
        ("WIN", "Winterberg", 51.19, 8.53), ("BRI", "Brilon", 51.39, 8.57), ("BER", "Bad Berleburg", 51.05, 8.39), ("SOE", "Soest", 51.57, 8.11), ("LIP", "Lippstadt", 51.67, 8.35),
        ("PAD", "Paderborn", 51.72, 8.75, 1), ("WAR", "Warburg", 51.49, 9.14), ("HOX", "Höxter", 51.77, 9.38), ("DET", "Detmold", 51.94, 8.88), ("BIE", "Bielefeld", 52.02, 8.53, 1),
        ("GUE", "Gütersloh", 51.91, 8.38), ("HER", "Herford", 52.11, 8.67), ("MIN", "Minden", 52.29, 8.92), ("LEV", "Leverkusen", 51.03, 7.00)],
    exits=[("NL1", "NL", 51.88, 5.85), ("NL2", "NL", 51.38, 6.08), ("NL3", "NL", 52.22, 6.80), ("NL4", "NL", 50.90, 5.92), ("BE1", "BE", 50.62, 6.0),
           ("RP1", "RP", 50.45, 7.38), ("RP2", "RP", 50.70, 7.75), ("RP3", "RP", 50.40, 6.55), ("HE1", "HE", 51.40, 9.40), ("HE2", "HE", 50.85, 8.55), ("HE3", "HE", 51.18, 8.85),
           ("NI1", "NI", 52.32, 8.05), ("NI2", "NI", 52.40, 9.20), ("NI3", "NI", 52.50, 7.35), ("NI4", "NI", 51.85, 9.62)],
    routes=[
        ("KLE", "NL1"), ("KLE", "WES"), ("KLE", "KRE"), ("KLE", "BOC"), ("WES", "BOC"), ("WES", "DUI", {"n": 2}), ("WES", "REC"), ("BOC", "COE"),
        ("BOC", "NL3"), ("GRO", "NL3"), ("GRO", "RHE"), ("GRO", "COE"), ("GRO", "MUE"), ("RHE", "NI3"), ("RHE", "NI1"), ("RHE", "MUE", {"n": 2}),
        ("COE", "MUE"), ("COE", "REC"), ("MUE", "NI1", {"n": 2}), ("MUE", "HAM", {"n": 2}), ("MUE", "REC"), ("MUE", "GUE"),
        ("DUI", "ESS", {"n": 2}), ("DUI", "DUS", {"n": 2}), ("DUI", "KRE"), ("DUI", "GEL"), ("GEL", "ESS", {"n": 2}), ("GEL", "REC"), ("ESS", "BOC2", {"n": 2}),
        ("ESS", "WUP"), ("ESS", "DUS"), ("BOC2", "DOR", {"n": 2}), ("BOC2", "HAG"), ("REC", "DOR"), ("DOR", "HAM", {"n": 2}), ("DOR", "HAG", {"n": 2}), ("HAM", "SOE", {"n": 2}),
        ("HAM", "GUE"), ("HAG", "WUP", {"n": 2}), ("HAG", "LUE", {"kind": "t"}), ("HAG", "ARN", {"kind": "t"}), ("WUP", "DUS", {"n": 2}), ("WUP", "LEV"), ("WUP", "GUM", {"kind": "t"}),
        ("DUS", "KRE"), ("DUS", "MGL"), ("DUS", "LEV", {"n": 2}), ("LEV", "KOE", {"n": 3}), ("KRE", "MGL"), ("KRE", "NL2"), ("MGL", "NL2"), ("MGL", "AAC"), ("MGL", "KOE"),
        ("KOE", "DUE", {"n": 2}), ("DUE", "AAC", {"n": 2}), ("AAC", "NL4"), ("AAC", "BE1"), ("DUE", "EUS"), ("AAC", "EUS", {"kind": "t"}), ("KOE", "BON", {"n": 2}), ("KOE", "EUS"),
        ("KOE", "GUM"), ("BON", "EUS"), ("BON", "RP1", {"n": 2}), ("EUS", "RP3", {"kind": "t"}), ("BON", "SIE", {"kind": "t"}),
        ("GUM", "OLP", {"kind": "t"}), ("GUM", "LUE", {"kind": "t"}), ("SIE", "OLP", {"kind": "t"}), ("SIE", "RP2"), ("SIE", "HE2", {"n": 2}),
        ("SIE", "BER", {"kind": "t"}), ("OLP", "LUE", {"kind": "t"}), ("OLP", "MES", {"kind": "t"}), ("LUE", "ARN", {"kind": "t"}), ("ARN", "MES"), ("ARN", "SOE"),
        ("MES", "WIN", {"kind": "t"}), ("MES", "BRI"), ("WIN", "BRI"), ("WIN", "BER", {"kind": "t"}), ("WIN", "HE3"), ("BER", "HE2"), ("BRI", "PAD", {"kind": "t"}), ("BRI", "WAR"),
        ("SOE", "LIP"), ("LIP", "PAD", {"n": 2}), ("LIP", "GUE"), ("PAD", "WAR"), ("PAD", "DET", {"kind": "t"}), ("PAD", "BIE"), ("PAD", "HOX", {"kind": "t"}),
        ("WAR", "HE1", {"n": 2}), ("WAR", "HOX"), ("HOX", "NI4"), ("HOX", "DET"), ("GUE", "BIE", {"n": 2}), ("BIE", "HER", {"n": 2}), ("BIE", "DET"), ("BIE", "NI1"),
        ("HER", "MIN"), ("HER", "DET"), ("MIN", "NI2", {"n": 2}), ("BRI", "HE3")],
    tickets=[dict(kind="pair", lo=4, hi=12, n=34), dict(kind="pair", lo=13, hi=24, n=12), dict(kind="multi", n=8), dict(kind="region", n=5)],
    home=[(5.95, 51.83), (6.15, 51.9), (6.4, 51.86), (6.72, 51.9), (6.83, 52.0), (6.71, 52.04), (6.9, 52.12), (7.0, 52.24), (7.07, 52.38), (7.3, 52.45), (7.6, 52.47), (7.95, 52.4),
          (8.05, 52.18), (8.33, 52.15), (8.45, 52.25), (8.7, 52.52), (8.95, 52.47), (9.1, 52.35), (9.12, 52.2), (9.0, 52.05), (9.3, 51.95), (9.45, 51.75), (9.45, 51.65),
          (9.3, 51.45), (9.05, 51.4), (8.85, 51.3), (8.75, 51.12), (8.55, 51.0), (8.45, 50.9), (8.25, 50.75), (8.13, 50.72), (8.0, 50.65), (7.85, 50.72), (7.65, 50.78),
          (7.45, 50.72), (7.3, 50.62), (7.2, 50.55), (6.95, 50.42), (6.75, 50.35), (6.42, 50.33), (6.2, 50.45), (6.05, 50.6), (6.02, 50.75), (5.97, 50.8), (6.05, 50.98),
          (6.05, 51.1), (6.17, 51.22), (6.08, 51.4), (6.2, 51.52), (6.05, 51.65), (5.95, 51.75)],
    water=[[(8.0, 51.49), (8.1, 51.505), (8.2, 51.49), (8.12, 51.48), (8.02, 51.48)], [(7.86, 51.08), (7.9, 51.1), (7.93, 51.07), (7.88, 51.05)],
           [(8.0, 51.33), (8.04, 51.34), (8.05, 51.31), (8.01, 51.31)], [(6.38, 50.62), (6.45, 50.64), (6.47, 50.6), (6.4, 50.58)], [(8.3, 52.52), (8.38, 52.53), (8.37, 52.48), (8.3, 52.49)],
           [(6.98, 51.4), (7.06, 51.41), (7.07, 51.395), (6.99, 51.39)], [(8.62, 51.27), (8.68, 51.28), (8.7, 51.25), (8.64, 51.25)]],
    rivers=[[(7.25, 50.55), (7.1, 50.73), (6.97, 50.93), (6.8, 51.15), (6.75, 51.3), (6.7, 51.45), (6.6, 51.65), (6.35, 51.8), (6.1, 51.85), (5.9, 51.88)],
            [(8.5, 51.25), (8.15, 51.4), (7.85, 51.45), (7.5, 51.4), (7.25, 51.41), (7.0, 51.4), (6.75, 51.43)],
            [(8.8, 51.75), (8.35, 51.68), (7.85, 51.68), (7.4, 51.65), (6.95, 51.66), (6.62, 51.65)],
            [(8.65, 51.83), (8.35, 51.9), (7.9, 52.0), (7.6, 52.1), (7.45, 52.28), (7.3, 52.5)], [(9.65, 51.4), (9.45, 51.7), (9.3, 51.95), (9.05, 52.1), (8.92, 52.3), (8.9, 52.55)],
            [(8.1, 50.95), (7.85, 50.82), (7.55, 50.78), (7.25, 50.79), (7.1, 50.78)], [(7.4, 51.15), (7.15, 51.26), (7.05, 51.17), (6.95, 51.08)],
            [(6.75, 50.55), (6.7, 50.85), (6.65, 51.05), (6.7, 51.2)], [(5.7, 50.8), (5.85, 51.1), (6.1, 51.4), (6.1, 51.6), (5.9, 51.8)],
            [(8.3, 51.15), (7.95, 51.2), (7.8, 51.25), (7.55, 51.38)], [(6.3, 50.55), (6.45, 50.8), (6.35, 51.0), (6.1, 51.1)], [(9.05, 51.45), (8.85, 51.35), (8.6, 51.28)]],
    mountains=[[(8.05, 51.02), (8.25, 51.12), (8.45, 51.18), (8.55, 51.08)], [(8.35, 50.98), (8.5, 50.95)]],
    hills=[[(7.2, 51.1), (7.45, 51.05), (7.6, 50.95)], [(6.25, 50.5), (6.6, 50.45), (6.9, 50.42)], [(7.22, 50.68), (7.28, 50.66)], [(7.75, 52.25), (8.2, 52.1), (8.5, 51.95), (8.8, 51.8), (8.95, 51.62)],
           [(8.35, 52.28), (8.9, 52.27)], [(8.0, 51.43), (8.4, 51.44)], [(7.95, 50.85), (8.2, 50.9)], [(7.75, 51.15), (7.95, 51.25)], [(9.1, 51.85), (9.25, 51.65)]],
    borders=[[(6.83, 52.0), (6.75, 52.4)], [(6.05, 50.6), (5.9, 50.7)], [(8.0, 50.65), (8.2, 50.45)], [(9.3, 51.45), (9.6, 51.3)], [(9.45, 51.75), (9.75, 51.8)]],
    forests=[(8.2, 51.15, 0.18), (8.45, 51.05, 0.12), (6.5, 50.5, 0.15), (7.35, 51.05, 0.12), (8.15, 51.45, 0.1), (6.05, 51.72, 0.05), (7.1, 51.75, 0.08), (8.6, 51.88, 0.12),
             (7.95, 50.95, 0.1), (9.1, 51.65, 0.08), (7.15, 50.7, 0.06), (7.75, 51.2, 0.08)],
    country_labels=[("NIEDERLANDE", 6.0, 52.35), ("BELGIEN", 5.85, 50.45), ("NIEDERSACHSEN", 8.3, 52.6), ("HESSEN", 9.1, 50.85), ("RHEINLAND-PFALZ", 7.6, 50.45)],
    seas=[],
    regions=[("Ruhrgebiet", 7.25, 51.56), ("Münsterland", 7.4, 52.05), ("Sauerland", 8.2, 51.27), ("Eifel", 6.55, 50.5), ("Ostwestfalen", 8.75, 52.05), ("Niederrhein", 6.35, 51.55), ("Bergisches Land", 7.35, 51.12)],
)

maps = {"deutschland": design(DE), "nrw": design(NRW)}
for mid, d in maps.items():
    js = ("// Eigener Spielplan (MyNotes), entworfen nach dem Vorbild von „Zug um Zug“. Städte an ihren echten Orten,\n"
          "// Strecken von Hand, Farben und Zielkarten berechnet. Nicht von Hand ändern – siehe tools/zug-designmaps.py.\n"
          "export default " + json.dumps(d, ensure_ascii=False, separators=(",", ":")) + ";\n")
    open(OUT + "zug-map-" + mid + ".js", "w").write(js)
    print(mid, len(js) // 1024, "KB", file=sys.stderr)
