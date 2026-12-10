import json,re,sys
q=json.load(open('/tmp/dl/ara-quranuthmanienc.json'))['quran']; t=json.load(open('/tmp/dl/taj.json'))
m={ (v['chapter'],v['verse']):v['text'] for v in q}
def norm(s): return s.replace('ـٰ','ٰ').replace(' ٰ','ٰ')
TAN='ًࣰٌࣱٍࣲ'
CLS={'hamzat_wasl':'ٱ','lam_shamsiyyah':'ل','qalqalah':'قطبجد',
'ghunnah':'نم','ikhfa':'ن'+TAN,'idghaam_ghunnah':'ن'+TAN,'idghaam_no_ghunnah':'ن'+TAN,'iqlab':'ن'+TAN+'ۭۢ',
'ikhfa_shafawi':'م','idghaam_shafawi':'م'}
MADD='اويىیٰۤٓـۦۧۥ'
for r in ['madd_2','madd_246','madd_muttasil','madd_munfasil','madd_6']: CLS[r]=MADD
def ok(s,i,rule):
    c=CLS.get(rule)
    if c is None: return True
    return 0<=i<len(s) and s[i] in c
out={}; stats={'ok':0,'bad':0,'free':0}
for a in t:
    k=(a['surah'],a['ayah']); s=norm(m[k]); shift=0; res=[]
    for x in sorted(a['annotations'],key=lambda x:x['start']):
        r=x['rule']
        if r not in CLS: 
            stats['free']+=1; res.append([r,x['start']+shift,x['end']+shift,0]); continue
        found=None
        for d in [0,-1,1,-2,2,-3,3,-4,4,-5,5]:
            if ok(s,x['start']+shift+d,r): found=d;break
        if found is None: stats['bad']+=1; continue
        if r in('hamzat_wasl','lam_shamsiyyah') or found==0: shift+=found
        st=x['start']+shift+(0 if r in('hamzat_wasl','lam_shamsiyyah') else found)
        stats['ok']+=1; res.append([r,st,st+(x['end']-x['start']),1])
    out[k]=(s,res)
print(stats)
json.dump({f'{k[0]}:{k[1]}':v for k,v in out.items()},open('/tmp/work/taj_aligned.json','w'),ensure_ascii=False)
def show(k):
    s,res=out[k]
    print(s); print([(r,s[a:b]) for r,a,b,_ in res])
for k in [(1,1),(1,7),(2,5),(2,19),(112,1),(112,4)]: show(k)
