"""Downloads the CC0 Poly Haven plants that bake_trees.py reads.

  mkdir plants && cd plants && python ../download.py fir_tree_01 fir_sapling_medium searsia_lucida fern_02 shrub_02 grass_medium_01 grass_medium_02
"""
import json,sys,os,urllib.request as u,concurrent.futures as f
def g(x): return u.urlopen(u.Request(x,headers={'User-Agent':'asset-fetch'}),timeout=100).read()
def one(a):
    os.makedirs(a,exist_ok=True); d=json.loads(g(f'https://api.polyhaven.com/files/{a}'))
    G=d['gltf']['1k']['gltf']; J=[(G['url'],f'{a}/{a}.gltf')]+[(v['url'],f'{a}/{k.split("/")[-1]}') for k,v in G['include'].items()]
    for k,v in d.items():
        if 'alpha' in k.lower(): 
            fm=v['1k']; e='png' if 'png' in fm else 'jpg'; J.append((fm[e]['url'],f'{a}/{k}.{e}'))
    for U,p in J:
        if not os.path.exists(p): open(p,'wb').write(g(U))
    return a,[(j[1],os.path.getsize(j[1])//1024) for j in J if 'lpha' in j[1]]
with f.ThreadPoolExecutor(6) as ex:
    for r in ex.map(one,sys.argv[1:]): print(r)
