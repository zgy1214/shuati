"""Import the supplied 渠运初级 DOCX, preserving source and cleanup provenance."""
import argparse
import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from zipfile import ZipFile
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
NS = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
# Verified page-number prefixes in the supplied document (1-based paragraphs).
PAGE_PREFIXES = {16: '12', 99: '17', 714: '120', 753: '121', 917: '145',
                 1094: '157', 1291: '174', 1798: '257'}
PAGE_ONLY_PARAGRAPHS = {585: '8687', 956: '146147', 1151: '161162', 1228: '166167'}


def compact(text):
    text = re.sub(r'\s+', ' ', text).strip()
    return re.sub(r'(?<=[\u4e00-\u9fff]) (?=[\u4e00-\u9fff])', '', text)


def parse(source):
    with ZipFile(source) as archive:
        root = ET.fromstring(archive.read('word/document.xml'))
    if root.findall('.//w:drawing', NS) or root.findall('.//w:object', NS):
        raise ValueError('Document contains non-text content; inspect before importing')
    lines = [''.join(t.text or '' for t in p.findall('.//w:t', NS))
             for p in root.findall('.//w:body//w:p', NS)]
    questions, cleanups, issues = [], [], []
    chapter = section = kind = ''
    current = None
    explanation_target = None
    types = {'单选题': 'single', '多选题': 'multiple', '判断题': 'true_false'}
    answer_count = 0
    tokens = []
    for n, original in enumerate(lines, 1):
        text = original.strip()
        if n in PAGE_PREFIXES:
            prefix = PAGE_PREFIXES[n]
            if not text.startswith(prefix):
                raise ValueError(f'Cleanup source changed at paragraph {n}')
            text = text[len(prefix):]
            cleanups.append({'paragraph': n, 'before': original, 'after': text, 'reason': 'embedded page number'})
        if n in PAGE_ONLY_PARAGRAPHS:
            if text != PAGE_ONLY_PARAGRAPHS[n]:
                raise ValueError(f'Cleanup source changed at paragraph {n}')
            cleanups.append({'paragraph': n, 'before': text, 'after': '', 'reason': 'embedded page numbers'})
            continue
        if text == '答案：错88':
            cleanups.append({'paragraph': n, 'before': text, 'after': '答案：错', 'reason': 'trailing page number'})
            text = '答案：错'
        if 'B1.9' in text:
            cleanups.append({'paragraph': n, 'before': text, 'after': text.replace('B1.9', 'B.1.9'), 'reason': 'missing option separator'})
            text = text.replace('B1.9', 'B.1.9')
        if text == '答案“C':
            cleanups.append({'paragraph': n, 'before': text, 'after': '答案：C', 'reason': 'answer separator typo'})
            text = '答案：C'
        # A few answer markers and subsequent questions share one paragraph.
        # Consume the whole marker so 正确答案 cannot split again before 答案.
        text = re.sub(r'((?:正确)?答案)', r'\n\1', text)
        text = re.sub(r'(答案[:：]\s*[对错])(?=\d+[.．])', r'\1\n', text)
        tokens.extend((n, part.strip()) for part in text.split('\n') if part.strip())
    for n, text in tokens:
        if not text:
            continue
        if re.match(r'^第[一二三四五六七八九十]+篇', text):
            explanation_target = None
            continue
        if re.match(r'^第[一二三四五六七八九十]+章', text):
            if current: issues.append({'paragraph': n, 'error': 'unfinished question before chapter'})
            chapter, section, kind = text, '', ''
            explanation_target = None
            continue
        if re.match(r'^第[一二三四五六七八九十]+节', text):
            if current: issues.append({'paragraph': n, 'error': 'unfinished question before section'})
            section, kind = text, ''
            explanation_target = None
            continue
        heading = re.fullmatch(r'[（(][一二三四]+[）)]\s*(单选题|多选题|判断题)', text)
        if heading:
            if current: issues.append({'paragraph': n, 'error': 'unfinished question before type'})
            kind = types[heading.group(1)]
            explanation_target = None
            continue
        answer = re.fullmatch(r'(?:正确)?答案\s*[:：]?\s*(.+)', text)
        if answer:
            answer_count += 1
            if not current:
                issues.append({'paragraph': n, 'error': 'answer without question'})
                continue
            value = answer.group(1).strip()
            tf = re.fullmatch(r'(正确|错误|对|错)[。.]?(.*)', value)
            inferred = 'true_false' if tf else ('single' if len(value) == 1 else 'multiple')
            if not current['type']:
                current['type'] = inferred
                current['meta']['typeInferredFromAnswer'] = True
            current['answer'] = [{'对': '正确', '错': '错误', '正确': '正确', '错误': '错误'}[tf.group(1)]] if tf else list(re.sub(r'[\s、,，]', '', value))
            if tf and tf.group(2):
                current['explanation'] = tf.group(2)
                current['meta']['explanationSource'] = 'source'
            body = '\n'.join(current.pop('_body'))
            options = list(re.finditer(r'(?<![A-Za-z])([A-H])(?:[.．、]|\s+)', body)) if current['type'] != 'true_false' else []
            current['question'] = compact(body[:options[0].start()] if options else body)
            current['options'] = [{'key': match.group(1), 'text': compact(body[match.end():options[i+1].start() if i+1 < len(options) else len(body)])} for i, match in enumerate(options)]
            current['meta']['sourceParagraphEnd'] = n
            questions.append(current)
            explanation_target = current if current['explanation'] else None
            current = None
            continue
        start = re.match(r'^(\d+)[.．、]\s*(.*)', text)
        if start and current is None:
            explanation_target = None
            current = {'id': f'quyun-{len(questions)+1:04d}', 'number': int(start.group(1)),
                       'chapter': chapter, 'section': section, 'type': kind, '_body': [start.group(2)],
                       'explanation': '', 'meta': {'sourceFile': source.name, 'sourceParagraphStart': n}}
        elif current:
            current['_body'].append(text)
        elif explanation_target:
            explanation_target['explanation'] = compact(explanation_target['explanation'] + text)
            explanation_target['meta']['sourceParagraphEnd'] = n
        else:
            issues.append({'paragraph': n, 'text': text, 'error': 'unrecognized content'})
    if current: issues.append({'error': 'last question missing answer'})
    for q in questions:
        keys = [o['key'] for o in q['options']]
        valid = all(q.get(k) for k in ['chapter', 'section', 'type', 'question', 'answer'])
        if q['type'] == 'true_false':
            valid = valid and not keys and q['answer'] in [['正确'], ['错误']]
        else:
            valid = valid and len(keys) >= 2 and keys == list('ABCDEFGH'[:len(keys)]) and all(o['text'] for o in q['options']) and set(q['answer']) <= set(keys) and len(set(q['answer'])) == len(q['answer'])
            valid = valid and (len(q['answer']) == 1 if q['type'] == 'single' else len(q['answer']) >= 2)
        if not valid: issues.append({'id': q['id'], 'error': 'invalid question/option/answer structure'})
    numbering_warnings, previous_numbers = [], {}
    for q in questions:
        group = (q['chapter'], q['section'], 'mixed' if q['meta'].get('typeInferredFromAnswer') else q['type'])
        previous = previous_numbers.get(group, 0)
        if q['number'] != previous + 1:
            numbering_warnings.append({'id': q['id'], 'sourceNumber': q['number'], 'previousNumber': previous,
                                       'note': 'Source numbering retained; app navigation uses unique IDs and list indexes'})
        previous_numbers[group] = q['number']
    report = {'sourceFile': str(source), 'sourceSha256': hashlib.sha256(source.read_bytes()).hexdigest(),
              'paragraphs': len(lines), 'answerMarkers': answer_count, 'total': len(questions),
              'types': dict(Counter(q['type'] for q in questions)), 'chapters': dict(Counter(q['chapter'] for q in questions)),
              'explanationsFromSource': sum(bool(q['explanation']) for q in questions),
              'inferredTypes': [q['id'] for q in questions if q['meta'].get('typeInferredFromAnswer')],
              'numberingWarnings': numbering_warnings, 'cleanups': cleanups, 'issues': issues}
    return lines, questions, report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('source', type=Path)
    args = parser.parse_args()
    lines, questions, report = parse(args.source)
    out = ROOT / 'data/banks/quyun-primary'
    out.mkdir(parents=True, exist_ok=True)
    (out / 'source.txt').write_text('\n'.join(lines), encoding='utf-8')
    (out / 'parse_report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    if report['issues']:
        raise ValueError(f"Import blocked: {len(report['issues'])} issues; see parse_report.json")
    (out / 'questions.json').write_text(json.dumps(questions, ensure_ascii=False, indent=2), encoding='utf-8')
    text = ['渠运初级题库', '按原材料保留标准答案和已有说明；未补充 AI 解析。', '']
    labels = {'single': '单选题', 'multiple': '多选题', 'true_false': '判断题'}
    for q in questions:
        text.extend([f"【{q['id']}】{q['chapter']} / {q['section']}",
                     f"题型：{labels[q['type']]} | 原题号：{q['number']}", q['question']])
        text.extend(f"{o['key']}. {o['text']}" for o in q['options'])
        text.append('答案：' + '、'.join(q['answer']))
        if q['explanation']: text.append('原文说明：' + q['explanation'])
        text.append('')
    (out / 'questions.txt').write_text('\n'.join(text), encoding='utf-8')
    bundled = ROOT / 'miniprogram/data/quyun-primary'
    bundled.mkdir(parents=True, exist_ok=True)
    chunks = []
    for i, start in enumerate(range(0, len(questions), 150)):
        name = f'questions-{i}'
        (bundled / f'{name}.js').write_text('module.exports = ' + json.dumps(questions[start:start+150], ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
        chunks.append(f"require('./{name}')")
    (bundled / 'index.js').write_text('module.exports = [].concat(' + ', '.join(chunks) + ')\n', encoding='utf-8')
    print(json.dumps({k: report[k] for k in ['total', 'types', 'chapters', 'issues']}, ensure_ascii=True))


if __name__ == '__main__':
    main()
