# Довідково, не запускається в репозиторії: еталонний Python-прототип fieldgen-2 (читає raw/ne_ua27.geojson — Natural Earth UA-xx — і field-sizes-2023.json). TS-порт: docs/fields/FIELD_CATALOG.md §7.
"""Builds oblasts.csv, tiers.json, catalog-sample.json, counts.json. Deterministic. Run: python3 scripts/build.py"""
import json, csv, math, hashlib, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from data_oblasts import *
ROOT = os.path.dirname(os.path.dirname(__file__))
RAW = os.path.join(ROOT, 'raw')
GEN_VERSION = 'fieldgen-2'
WORLD_SEED = 'sadyba-ua-v1'
AREA_SCALE = 1/1000          # game hectares of fields per real hectare of arable (рілля)
CROPS = ['wheat','barley','corn','sunflower','soy','rapeseed']
OBLAST_NAME = {oid: name for oid, name, *_ in OBLASTS}
def instr(name):
    # «Херсонська» → «Херсонською областю»; «м. Київ» не буває донором
    if name.startswith('м. '): return name
    if name.endswith('а'): return name[:-1]+'ою областю'
    return name+' областю'

def price_of(oid):
    src = oid if oid in PRICE else PRICE_PROXY.get(oid)
    if not src: return None
    avg, med = PRICE[src]
    neighbor = None if src == oid else src
    return dict(avg=avg, med=med, neighbor=neighbor, neighborName=OBLAST_NAME[src] if neighbor else None)

def rent_of(oid):
    src = oid if oid in RENT else RENT_PROXY.get(oid)
    if not src: return None
    val = RENT[src]
    neighbor = None if src == oid else src
    return dict(uah=val, neighbor=neighbor, neighborName=OBLAST_NAME[src] if neighbor else None)

def make_price_ref(pr, ha):
    if not pr: return None
    d = dict(uahPerHa=pr['med'], totalUah=round(pr['med']*ha), basis='медіана угод',
             source='S6', asOf='2026-10', secondary=True)
    if pr['neighbor']:
        d.update(label='довідкове, за сусідньою областю', neighborOblastId=pr['neighbor'],
                 neighborName=pr['neighborName'], basis=f"медіана угод, за {instr(pr['neighborName'])}")
    else:
        d['label'] = 'довідкове'
    return d

def make_rent_ref(rn, ha):
    if not rn: return None
    d = dict(uahPerHaYear=rn['uah'], totalUahYear=round(rn['uah']*ha), source='S7', asOf='2025-11', secondary=True)
    if rn['neighbor']:
        d.update(label='довідкове, за сусідньою областю', neighborOblastId=rn['neighbor'], neighborName=rn['neighborName'])
    else:
        d['label'] = 'довідкове'
    return d

# ---------- PRNG (mulberry32) + FNV-1a, identical to the TS port in generator-notes.md
def fnv1a(s):
    h = 0x811c9dc5
    for b in s.encode('utf-8'):
        h ^= b; h = (h * 0x01000193) & 0xffffffff
    return h
def mulberry32(a):
    st = [a & 0xffffffff]
    def r():
        st[0] = (st[0] + 0x6D2B79F5) & 0xffffffff
        t = st[0]
        t = ((t ^ (t >> 15)) * (t | 1)) & 0xffffffff
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & 0xffffffff)) & 0xffffffff
        return ((t ^ (t >> 14)) & 0xffffffff) / 4294967296
    return r

# ---------- tiers
TIERS = [
 dict(id='T1', name='Пай', minHa=2, maxHa=5, kinds=['strip'], templates=4, buy=True, rent=True, unlock='start'),
 dict(id='T2', name='Наділ', minHa=5, maxHa=10, kinds=['strip','rect'], templates=4, buy=True, rent=True, unlock='start'),
 dict(id='T3', name='Фермерське поле', minHa=10, maxHa=25, kinds=['rect','trapezoid'], templates=5, buy=True, rent=True, unlock='start'),
 dict(id='T4', name='Поле', minHa=25, maxHa=50, kinds=['rect','trapezoid','irregular'], templates=6, buy=True, rent=True, unlock='progress-1'),
 dict(id='T5', name='Велике поле', minHa=50, maxHa=100, kinds=['rect','trapezoid','irregular'], templates=6, buy=True, rent=True, unlock='progress-2'),
 dict(id='T6', name='Масив', minHa=100, maxHa=200, kinds=['irregular','trapezoid'], templates=5, buy='later', rent=True, unlock='progress-3'),
 dict(id='T7', name='Великий масив', minHa=200, maxHa=1000, kinds=['irregular'], templates=4, buy='later', rent=True, unlock='progress-4'),
]
# satellite bins: [0,2,5,10,25,50,100,200,400] -> tiers (bin 0 '<2 ha' excluded: присадибні/городи)
BIN2TIER = {1:'T1',2:'T2',3:'T3',4:'T4',5:'T5',6:'T6',7:'T7',8:'T7'}

def poly_area(p):
    return abs(sum(p[i][0]*p[(i+1)%len(p)][1]-p[(i+1)%len(p)][0]*p[i][1] for i in range(len(p))))/2
def normalize(p):
    a = poly_area(p); cx = sum(x for x,_ in p)/len(p); cy = sum(y for _,y in p)/len(p)
    s = 1/math.sqrt(a)
    return [[round((x-cx)*s,4), round((y-cy)*s,4)] for x,y in p]

def make_template(kind, rnd):
    if kind == 'strip':          # паї: long narrow strips (aspect 1:5..1:12), slight skew
        w = 1; h = 5 + rnd()*7; sk = (rnd()-.5)*0.6
        p = [[0,0],[w,0],[w+sk,h],[sk,h]]
    elif kind == 'rect':         # rectangle 1:1.2..1:3 with 0-2 cut corners (дорога / лісосмуга)
        w = 1; h = 1.2 + rnd()*1.8; c = 0.08 + rnd()*0.15
        p = [[0,0],[w,0],[w,h],[0,h]]
        if rnd() < .6: p = [[0,0],[w-c,0],[w,c],[w,h],[0,h]]
        if rnd() < .4: p = p[:-1] + [[c,h],[0,h-c]]
    elif kind == 'trapezoid':
        w = 1; h = 0.8 + rnd()*1.6
        p = [[0,0],[w,0],[w-0.05-0.3*rnd(),h],[0.05+0.3*rnd(),h]]
    else:                        # irregular: 6-9 vertices on a stretched ellipse, jittered (балки, дороги)
        n = 6 + int(rnd()*4); ax = 1; ay = 0.6 + rnd()*0.8; p = []
        for i in range(n):
            t = 2*math.pi*i/n + (rnd()-.5)*0.35; r = 0.8 + rnd()*0.35
            p.append([ax*r*math.cos(t), ay*r*math.sin(t)])
    return normalize(p)

def build_templates():
    out = []
    for t in TIERS:
        rnd = mulberry32(fnv1a(f'{WORLD_SEED}:templates:{t["id"]}'))
        for i in range(t['templates']):
            kind = t['kinds'][i % len(t['kinds'])]
            pts = make_template(kind, rnd)
            xs = [x for x,_ in pts]; ys = [y for _,y in pts]
            out.append(dict(id=f'TPL-{t["id"]}-{i+1:02d}', tier=t['id'], kind=kind, points=pts,
                            aspect=round((max(ys)-min(ys))/(max(xs)-min(xs)),2), unitArea=1,
                            source='procedural', assumption=True))
    return out

# ---------- geo
def load_geo():
    g = json.load(open(os.path.join(RAW,'ne_ua27.geojson')))
    out = {}
    for f in g['features']:
        geom = f['geometry']; polys = geom['coordinates'] if geom['type']=='MultiPolygon' else [geom['coordinates']]
        out[f['properties']['iso_3166_2']] = polys
    return out
def pip(x, y, ring):
    ins = False; j = len(ring)-1
    for i in range(len(ring)):
        xi, yi = ring[i][:2]; xj, yj = ring[j][:2]
        if ((yi > y) != (yj > y)) and (x < (xj-xi)*(y-yi)/(yj-yi+1e-15)+xi): ins = not ins
        j = i
    return ins
def in_multi(x, y, polys):
    for poly in polys:
        if pip(x, y, poly[0]) and not any(pip(x, y, h) for h in poly[1:]): return True
    return False

def main():
    sat = json.load(open(os.path.join(ROOT,'field_sizes_2023.json'))); bins = sat.pop('_bins')
    crops = json.load(open(os.path.join(RAW,'crops2021_raw.json')))
    geo = load_geo()
    num = lambda s: float(s.replace(' ','').replace(',','.')) if s and s[0].isdigit() else None
    rows = []; counts = {}
    for oid, name, satname, rilla, kse in OBLASTS:
        s = sat.get(satname) if satname else None
        # crop shares
        if oid in ('UA-43','UA-40'):
            cv = CRIMEA_2010; cyear = '2010'
        elif oid in CROPNAME:
            cv = {c: num(crops[c].get(CROPNAME[oid])) or 0 for c in CROPS}; cyear = '2021'
        else:
            cv = None; cyear = None
        cs = {c: round(cv[c]/sum(cv.values()),3) for c in CROPS} if cv and sum(cv.values())>0 else None
        # game area budget
        budget = rilla*1000*AREA_SCALE
        tiercounts = {t['id']:0 for t in TIERS}; tierha = {}
        if s and oid != 'UA-30':
            ha_t = {}; n_t = {}
            for bi, tid in BIN2TIER.items():
                ha_t[tid] = ha_t.get(tid,0)+s['haByBin'][bi]; n_t[tid] = n_t.get(tid,0)+s['countByBin'][bi]
            tot = sum(ha_t.values())
            raw_c = {tid: budget*ha_t[tid]/tot/(ha_t[tid]/n_t[tid]) if n_t[tid] else 0 for tid in ha_t}
            total = round(sum(raw_c.values()))
            fl = {k: int(math.floor(v)) for k,v in raw_c.items()}
            rem = total - sum(fl.values())
            for k in sorted(raw_c, key=lambda k: -(raw_c[k]-fl[k]))[:max(rem,0)]: fl[k] += 1
            tiercounts = fl
            tierha = {k: round(ha_t[k]/n_t[k],1) if n_t[k] else None for k in ha_t}
        totalFields = sum(tiercounts.values())
        counts[oid] = dict(name=name, budgetHa=round(budget,1), tierCounts=tiercounts, totalFields=totalFields,
                           tierMeanHaReal=tierha)
        pr, rn = price_of(oid), rent_of(oid)
        rows.append(dict(
            oblastId=oid, name=name, arableKha_2006=rilla, arableSrc='S1 (6-зем, 01.01.2006)',
            arableFallowKha_2021_KSE=kse if kse else '', sat2023_fields=s['n'] if s else '', sat2023_ha=s['totalHa'] if s else '',
            sat2023_medianHa=s['median'] if s else '', sat2023_areaWeightedMedianHa=s['areaWeightedMedian'] if s else '',
            sat2023_p90Ha=s['p90'] if s else '', satSrc=('S3 '+satname+(' (разом із Севастополем)' if satname=='Crimea' else '')) if s else '—',
            **{f'crop_{c}': (cs[c] if cs else '') for c in CROPS}, cropYear=cyear or '', cropSrc='S4' if cs else '—',
            soilZones=json.dumps(SOIL[oid]), soilSrc='S8 + ASSUMPTION (частки оцінено за картою)',
            salePriceAvgUahHa=pr['avg'] if pr else '', salePriceMedianUahHa=pr['med'] if pr else '',
            priceSrc=('S6 (довідкове, за сусідньою областю: '+pr['neighborName']+')') if pr and pr['neighbor'] else ('S6 (вторинне, 11.2025–10.2026)' if pr else '—'),
            priceNeighbor=pr['neighbor'] if pr and pr['neighbor'] else '',
            rentUahHaYear=rn['uah'] if rn else '',
            rentSrc=('S7 (довідкове, за сусідньою областю: '+rn['neighborName']+')') if rn and rn['neighbor'] else ('S7 (вторинне, 11.2025)' if rn else '—'),
            rentNeighbor=rn['neighbor'] if rn and rn['neighbor'] else '',
            game_budgetHa=round(budget,1), game_fields=totalFields,
            **{f'game_{t["id"]}': tiercounts[t['id']] for t in TIERS}))
    with open(os.path.join(ROOT,'oblasts.csv'),'w',newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
    templates = build_templates()
    # national tier stats from satellite
    nat = {t['id']:{'count':0,'ha':0} for t in TIERS}
    for k,v in sat.items():
        for bi,tid in BIN2TIER.items(): nat[tid]['count'] += v['countByBin'][bi]; nat[tid]['ha'] += v['haByBin'][bi]
    natN = sum(x['count'] for x in nat.values()); natA = sum(x['ha'] for x in nat.values())
    game_tot = {t['id']: sum(c['tierCounts'][t['id']] for c in counts.values()) for t in TIERS}
    for t in TIERS:
        t['realShareOfFieldsPct'] = round(100*nat[t['id']]['count']/natN,1)
        t['realShareOfAreaPct'] = round(100*nat[t['id']]['ha']/natA,1)
        t['realMeanHa'] = round(nat[t['id']]['ha']/nat[t['id']]['count'],1)
        t['gameCount'] = game_tot[t['id']]
        t['templateIds'] = [x['id'] for x in templates if x['tier']==t['id']]
    json.dump(dict(version=GEN_VERSION, worldSeed=WORLD_SEED, areaScale=AREA_SCALE,
                   note='Межі тирів — ігрове рішення на основі розподілу S3 (поля ≥ 2 га). realShare* — факт S3 2023 без полів < 2 га.',
                   tiers=TIERS, shapeTemplates=templates, soilZones=SOIL_LABEL),
              open(os.path.join(ROOT,'tiers.json'),'w'), ensure_ascii=False, indent=1)
    json.dump(counts, open(os.path.join(ROOT,'counts.json'),'w'), ensure_ascii=False, indent=1)
    # ---------- full generation (all oblasts), sample written for 3 oblasts
    tplByTier = {t['id']: t['templateIds'] for t in TIERS}
    allf = {}
    for oid, name, *_ in OBLASTS:
        c = counts[oid]; polys = geo[oid]; rnd = mulberry32(fnv1a(f'{WORLD_SEED}:{oid}'))
        xs = [p[0] for poly in polys for p in poly[0]]; ys = [p[1] for poly in polys for p in poly[0]]
        bb = (min(xs),min(ys),max(xs),max(ys))
        n = c['totalFields']; area_deg = (bb[2]-bb[0])*(bb[3]-bb[1])
        dmin = 0.6*math.sqrt(area_deg/max(n,1)) if n else 0
        placed = []; fields = []; idx = 0
        for t in reversed(TIERS):   # big first, so large fields get space
            for _ in range(c['tierCounts'][t['id']]):
                idx += 1
                # log-uniform size inside tier
                ha = round(math.exp(math.log(t['minHa']) + rnd()*(math.log(t['maxHa'] if t['id']!='T7' else 400)-math.log(t['minHa']))),1)
                tpl = tplByTier[t['id']][int(rnd()*len(tplByTier[t['id']]))]
                rot = int(rnd()*24)*15; mirror = rnd() < .5
                best = None
                for attempt in range(80):
                    x = bb[0]+rnd()*(bb[2]-bb[0]); y = bb[1]+rnd()*(bb[3]-bb[1])
                    if not in_multi(x,y,polys): continue
                    best = (x,y)
                    if all((x-px)**2+(y-py)**2 >= (dmin*(0.5 if attempt>40 else 1))**2 for px,py in placed): break
                x,y = best
                placed.append((x,y))
                zones = SOIL[oid]; r = rnd(); acc = 0; zone = list(zones)[-1]
                for z,wz in zones.items():
                    acc += wz
                    if r < acc: zone = z; break
                fields.append(dict(id=f'{oid}-F{idx:04d}', oblastId=oid, tier=t['id'], areaHa=ha, shapeTemplateId=tpl,
                    rotationDeg=rot, mirror=mirror, anchor=[round(x,4),round(y,4)], soilZone=zone,
                    cropSuitability=None, mode='free', fieldId=None,
                    priceRef=make_price_ref(price_of(oid), ha), rentRef=make_rent_ref(rent_of(oid), ha)))
        # calibrate sizes: tier total = count x real mean of that tier in this oblast (S3), clamped to tier range
        for t in TIERS:
            fs = [f_ for f_ in fields if f_['tier']==t['id']]
            m = c['tierMeanHaReal'].get(t['id']) if c['tierMeanHaReal'] else None
            if fs and m:
                k = m*len(fs)/sum(f_['areaHa'] for f_ in fs)
                for f_ in fs:
                    f_['areaHa'] = round(min(max(f_['areaHa']*k, t['minHa']), t['maxHa']*0.999),1)
                    if f_['priceRef']: f_['priceRef']['totalUah'] = round(f_['priceRef']['uahPerHa']*f_['areaHa'])
                    if f_['rentRef']: f_['rentRef']['totalUahYear'] = round(f_['rentRef']['uahPerHaYear']*f_['areaHa'])
        allf[oid] = fields
    # crop suitability from oblast crop shares (S4) – default weights, not yield
    csv_rows = {r['oblastId']: r for r in rows}
    for oid, fs in allf.items():
        cs = {c: csv_rows[oid][f'crop_{c}'] for c in CROPS}
        for f_ in fs: f_['cropSuitability'] = cs if cs['wheat'] != '' else None
    json.dump(counts, open(os.path.join(ROOT,'counts.json'),'w'), ensure_ascii=False, indent=1)
    with open(os.path.join(ROOT,'oblasts.csv'),'w',newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
    digest = hashlib.sha256(json.dumps(allf, sort_keys=True).encode()).hexdigest()[:16]
    sample = dict(generatorVersion=GEN_VERSION, worldSeed=WORLD_SEED, digest=digest,
        note='Повний каталог генерується з seed; тут — 3 області повністю. Умовні ділянки гри, не кадастр. Усі поля доступні для оренди, купівлі й роботи.',
        totals=dict(fields=sum(len(v) for v in allf.values()),
                    gameHa=round(sum(f['areaHa'] for v in allf.values() for f in v))),
        oblasts={k: allf[k] for k in ('UA-05','UA-21','UA-65')})
    json.dump(sample, open(os.path.join(ROOT,'catalog-sample.json'),'w'), ensure_ascii=False, indent=1)
    json.dump(allf, open(os.path.join(ROOT,'catalog-full.json'),'w'), ensure_ascii=False)
    print(json.dumps(sample['totals'], ensure_ascii=False), digest)
    for t in TIERS: print(t['id'], t['name'], t['minHa'], t['maxHa'], 'real%n', t['realShareOfFieldsPct'], 'real%ha', t['realShareOfAreaPct'], 'mean', t['realMeanHa'], 'game', t['gameCount'])
    for oid,c in counts.items(): print(oid, c['name'], c['budgetHa'], c['totalFields'], c['tierCounts'])
main()
