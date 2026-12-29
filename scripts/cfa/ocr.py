"""Offline OCR: one page per solution. Locate the three labels independently of text OCR."""
import json, sys, threading, concurrent.futures, time
from pathlib import Path
import pypdfium2 as pdf
from PIL import Image, ImageOps
import numpy as np
import tesserocr as tess

subjects = [('fsa','财务报表',130), ('ci','公司金融',67), ('eq','股权投资',154), ('fi','固定收益',106),
            ('eco','经济学',76), ('alt','另类投资',61), ('qm','数量分析',93), ('der','衍生品',65),
            ('eth','职业道德',148), ('pm','组合管理',100)]
state = threading.local()

def scan(img, work, key):
    if not hasattr(state, 'api'):
        state.api = tess.PyTessBaseAPI(path=str(work), lang='eng', psm=tess.PSM.SINGLE_BLOCK)
    api = state.api
    a = np.asarray(img)
    mask = (a[:,12:30]<145).sum(1)>=2
    starts = np.where(mask & ~np.roll(mask,1))[0]
    ys=[]
    for y in starts:
        if y>37 and (not ys or y-ys[-1]>17) and (a[y:y+16,12:30]<145).sum()>28:
            ys.append(int(y))
    if len(ys)!=4: raise ValueError((key,ys))
    # The bold "Correct" has the identical glyphs on every page.
    template = np.asarray(Image.open(work/'label.png')).astype(float)
    def score(y):
        return round(min(np.abs(a[y+i:y+i+13,34+j:90+j].astype(float)-template).mean()
                         for i in range(-2,3) for j in range(-2,3)),2)
    scores = [score(y) for y in ys[:3]]
    ans = int(np.argmin(scores))
    data=[]
    for i, y in enumerate(ys):
        bottom = ys[i+1]-6 if i<3 else img.height-3
        part = img.crop((31 if i<3 else 5, y-6, img.width-4,bottom))
        part = ImageOps.autocontrast(part,cutoff=1)
        part = ImageOps.expand(part.resize((part.width*2,part.height*2),Image.Resampling.LANCZOS),12,255)
        api.SetImage(part)
        text=api.GetUTF8Text().strip()
        data.append([text,api.MeanTextConf()])
    record=dict(key=key, answer='ABC'[ans], scores=scores, ys=ys, data=data)
    (work/'ocr'/(key+'.json')).write_text(json.dumps(record,ensure_ascii=False), encoding='utf8')

def generate(root, work):
    (work/'ocr').mkdir(exist_ok=True)
    (work/'images').mkdir(exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        active=[]
        start=time.time()
        for code,name,count in subjects:
            d=pdf.PdfDocument(root/'1000题答案'/(name+'.pdf'))
            assert len(d)==count
            for i,p in enumerate(d):
                key=f'{code}-{i+1}'
                if (work/'ocr'/(key+'.json')).exists(): continue
                assert p.get_textpage().get_text_bounded().strip()==f'-{i+1}-'
                img=p.render().to_pil().convert('L')
                if key=='fsa-1': img.crop((34,172,90,185)).save(work/'label.png')
                if key in ['fi-30','eth-105','eq-64']:
                    img=img.crop((11,0,829,img.height-10)).point(lambda x: max(0,min(255,(x-130)*3)))
                    canvas=Image.new('L',(840,img.height),255);canvas.paste(img,(11,0));img=canvas
                img.save(work/'images'/(key+'.png'),compress_level=1)
                active.append((key,pool.submit(scan,img,work,key)))
            d.close()
        for i,(key,result) in enumerate(active):
            try: result.result()
            except Exception as e: print(key,e,flush=True)
            if i%50==0: print(i,round(time.time()-start,1),flush=True)
if __name__ == '__main__':
    generate(Path(sys.argv[1]), Path(sys.argv[2]))
