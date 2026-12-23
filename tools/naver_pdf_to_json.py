#!/usr/bin/env python3
"""Convert Naver English wordbook print PDF to a local JSON file. No network.
Requires PyMuPDF: python -m pip install pymupdf
Usage: python tools/naver_pdf_to_json.py input.pdf output.json --status unmemorized
Layout-specific; review every imported record. Line breaks are preserved."""
import argparse, json, re
import fitz
def convert(path,status):
    out=[]; cur=None
    with fitz.open(path) as doc:
        for page in doc:
            lines=[]
            for b in page.get_text('dict')['blocks']:
                for l in b.get('lines',[]):
                    s=''.join(a['text'] for a in l['spans']).replace('\xa0',' ')
                    x,y=l['bbox'][:2]
                    z=max(a['size'] for a in l['spans'])
                    lines.append((y,x,z,s))
            for y,x,z,s in sorted(lines):
                if s.strip() in ('메모','영어 단어장'): continue
                if z>13 and abs(x-15)<1:
                    m=re.match(r'^(.*?)(?:\s+(\[.*\]))?$',s.strip())
                    head=m.group(1)
                    cur=dict(word=head.replace('·','').replace('|',''),headword=head,pronunciation=m.group(2) or '',meaning=[],examples=[],memo=[],source='naver_print_pdf',status=status,saved_date=None)
                    out.append(cur); continue
                if cur is None: raise ValueError('Unsupported PDF layout')
                if (abs(x-26.1)<.5 and z>8) or (cur['memo'] and x<10 and z>8): cur['memo'].append(s)
                elif z<8: cur['examples'].append(s)
                elif z<11: cur['meaning'].append(s)
                else: raise ValueError('Unrecognized PDF line: '+s)
    if not out or any(not r['meaning'] for r in out): raise ValueError('No valid wordbook or incomplete definitions')
    for r in out:
        for k in ('meaning','examples','memo'): r[k]='\n'.join(r[k])
    return out
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('input'); p.add_argument('output'); p.add_argument('--status',choices=['unmemorized','memorized'],required=True)
    a=p.parse_args(); rows=convert(a.input,a.status)
    with open(a.output,'w',encoding='utf-8') as f: json.dump(rows,f,ensure_ascii=False,indent=2)
    print(f'{len(rows)} words; review before import.')
