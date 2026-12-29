"""Package a zoomable, locally rendered facsimile as a secondary check on mathematical OCR."""
import sys,json,collections
from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parents[2]/'miniprogram'
work=Path(sys.argv[1])
chapters=collections.defaultdict(list)
for r in json.loads((work/'draft.json').read_text(encoding='utf8')):
    code=r['code']
    chapters[code].append(r)
for code,rows in chapters.items():
    folder=root/'original'/code
    folder.mkdir(exist_ok=True,parents=True)
    size=0
    for r in rows:
        name=str(r['number'])
        with Image.open(work/'images'/(code+'-'+name+'.png')) as im:
            im=im.crop((5,42,im.width-4,im.height-4)).point(lambda x:255 if x>174 else 0,'1')
            file=folder/(name+'.png')
            im.save(file,optimize=True)
            size+=file.stat().st_size
    print(code,size,flush=True)
