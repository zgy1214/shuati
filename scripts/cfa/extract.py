"""Build the CFA draft from the question booklet and local OCR output."""
import collections, json, re, sys
from pathlib import Path
import pdfplumber
from ocr import subjects

def clean(text):
    text = re.sub(r'\s+', ' ', text).strip().replace('￡','£')
    return re.sub(r'(?<=[a-xz])1(?=[a-z])',' ',text).replace('ETF s','ETFs').replace('IPO s','IPOs')

def solution(work, key):
    raw=json.loads((work/'ocr'/f'{key}.json').read_text(encoding='utf8'))
    assert min(raw['scores'])<25 and sorted(raw['scores'])[1]>40
    en=[]
    for i,(s,confidence) in enumerate(raw['data'][:3]):
        s=s.replace('Inorrect because','Incorrect because')
        prefix = 'Correct' if raw['answer']=='ABC'[i] else 'Incorrect'
        assert s.startswith(prefix),(key,s)
        s=re.sub(r'(?<=\w)-\n(?=[a-z])','-',s)
        s=re.sub(r'\s*\n\s*\n\s*','§',s)
        s=re.sub(r'\s+',' ',s).replace('§','\n')
        s=re.sub(r'^(Incorrect|Correct)[,.]? ?\n?',r'\1 ',s)
        s=s.replace('—','−').replace(' x ',' × ')
        en.append(s.strip())
    title,*obj=raw['data'][3][0].splitlines()
    return dict(answer=raw['answer'],en=en,topic=title,objective=clean(' '.join(obj)).lstrip('=+•-—. *°'))

def read(root,work):
    result=[]
    with pdfplumber.open(next(root.glob('*.pdf'))) as book:
        assert len(book.pages)==202
        chap=-1
        for pg,p in enumerate(book.pages,1):
            tables=p.find_tables()
            def outside(obj):
                if obj['object_type']!='char':return True
                x=(obj['x0']+obj['x1'])/2
                y=(obj['top']+obj['bottom'])/2
                return y<770 and not any(t.bbox[0]<x<t.bbox[2] and t.bbox[1]<y<t.bbox[3] for t in tables)
            lines=p.filter(outside).extract_text_lines(return_chars=False,x_tolerance=1.6)
            for i,t in enumerate(tables): lines.append(dict(top=t.bbox[1],text=f'@@{i}@@'))
            lines.sort(key=lambda ln: ln['top'])
            text='\n'.join(l['text'] for l in lines)
            if re.match('[一-龥]',text):
                chap+=1
                code,filename,count=subjects[chap]
                title = '公司发行人' if code=='ci' else filename
                assert text.startswith(title)
                expected=1
            sections=re.split(r'(?m)^(\d+)\.(?!\d)',text)
            for n,part in zip(sections[1::2],sections[2::2]):
                assert int(n)==expected,(pg,title,n,expected)
                expected+=1
                key=code+'-'+n
                parts=re.split(r'(?m)^[ABC]\.',part)
                assert len(parts)==4,(pg,key,part)
                seg=re.split(r'@@(\d+)@@',parts[0])
                assert len(seg) in (1,3) and '@@' not in ''.join(parts[1:]),(pg,key,part)
                row=dict(code=code,subject=title,answerFile=filename,number=int(n),page=pg,
                         stem=clean(seg[0]),options=list(map(clean,parts[1:])),**solution(work,key))
                if len(seg)==3:
                    rows=[[clean(c or '') for c in r] for r in tables[int(seg[1])].extract(x_tolerance=1.6)]
                    labels=code=='eth' and re.match(r'(Procedure|Statement)',rows[0][0]) is not None
                    header=not labels and (len(rows[0])>2 or not re.search(r'\d',rows[0][-1]))
                    row.update(table=dict(rows=rows,header=header,labels=labels),after=clean(seg[2]))
                result.append(row)
            p.close()
    assert collections.Counter(r['code'] for r in result)=={c:n for c,_,n in subjects}
    (work/'draft.json').write_text(json.dumps(result,ensure_ascii=False,indent=1),encoding='utf8')
    print(len(result),'questions,',sum('table' in r for r in result),'tables')

if __name__=='__main__':
    read(Path(sys.argv[1]),Path(sys.argv[2]))
