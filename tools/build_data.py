import json
info=json.load(open('/tmp/dl/info.json'))
al=json.load(open('/tmp/work/taj_aligned.json'))
RULES=['hamzat_wasl','lam_shamsiyyah','madd_2','madd_246','madd_muttasil','madd_munfasil','madd_6','qalqalah','ghunnah','ikhfa','ikhfa_shafawi','idghaam_ghunnah','idghaam_no_ghunnah','idghaam_shafawi','idghaam_mutajaanisain','idghaam_mutaqaaribain','iqlab','silent']
NAMES="الفاتحة البقرة آل_عمران النساء المائدة الأنعام الأعراف الأنفال التوبة يونس هود يوسف الرعد إبراهيم الحجر النحل الإسراء الكهف مريم طه الأنبياء الحج المؤمنون النور الفرقان الشعراء النمل القصص العنكبوت الروم لقمان السجدة الأحزاب سبأ فاطر يس الصافات ص الزمر غافر فصلت الشورى الزخرف الدخان الجاثية الأحقاف محمد الفتح الحجرات ق الذاريات الطور النجم القمر الرحمن الواقعة الحديد المجادلة الحشر الممتحنة الصف الجمعة المنافقون التغابن الطلاق التحريم الملك القلم الحاقة المعارج نوح الجن المزمل المدثر القيامة الإنسان المرسلات النبأ النازعات عبس التكوير الانفطار المطففين الانشقاق البروج الطارق الأعلى الغاشية الفجر البلد الشمس الليل الضحى الشرح التين العلق القدر البينة الزلزلة العاديات القارعة التكاثر العصر الهمزة الفيل قريش الماعون الكوثر الكافرون النصر المسد الإخلاص الفلق الناس".split()
NAMES=[n.replace('_',' ') for n in NAMES]; assert len(NAMES)==114
surahs=[];taj={}
for c in info['chapters']:
    n=c['chapter']; ay=[];pg=[];jz=[]
    for v in c['verses']:
        k=f"{n}:{v['verse']}"; s,res=al[k]; ay.append(s); pg.append(v['page']); jz.append(v['juz'])
        if res: taj[k]=[[RULES.index(r),a,b] for r,a,b,okk in res if r in RULES]
    surahs.append({'n':n,'name':NAMES[n-1],'mk':1 if c['revelation']=='Mecca' else 0,'a':ay,'p':pg,'j':jz})
json.dump({'source':'Uthmani Hafs text (quranacademy via fawazahmed0/quran-api); pages/juz: Madani 604','surahs':surahs},open('/home/user/dinyah/data/quran.json','w'),ensure_ascii=False,separators=(',',':'))
json.dump({'source':'cpfair/quran-tajweed (CC BY 4.0), auto-aligned','rules':RULES,'a':taj},open('/home/user/dinyah/data/tajweed.json','w'),ensure_ascii=False,separators=(',',':'))
