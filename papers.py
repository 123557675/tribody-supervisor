"""Read local source excerpts or render a saved task. Never contacts a model."""
import io,json,sys,re,subprocess,zipfile,base64
from pathlib import Path
from itertools import islice
ROOT=Path(__file__).resolve().parent

def ocr(im):
    from PIL import ImageOps
    im=ImageOps.exif_transpose(im)
    im.thumbnail((3600,3600))
    rgba=im.convert('RGBA')
    rgb=rgba.convert('RGB')
    rgb.paste('white',(0,0,*im.size),rgba.getchannel('A').point(lambda x:255-x))
    out=subprocess.run([str(ROOT/'bin/LocalOcr.exe'),*map(str,im.size)],input=rgb.convert('RGBA').tobytes('raw','BGRA'),capture_output=True,timeout=35,creationflags=subprocess.CREATE_NO_WINDOW)
    if out.returncode: raise ValueError('本地 OCR 不可用，请检查 Windows 语言包')
    return re.sub(r'(?<=[\u3400-\u9fff]) +(?=[\u3400-\u9fff])','',out.stdout.decode('utf8').strip())

def extract(b):
    file=b['name']
    ext=Path(file).suffix.lower()
    buf=io.BytesIO(Path(b['path']).read_bytes() if 'path' in b else base64.b64decode(b['data'],validate=True))
    lo,hi=b['start'],b['end']
    selected=lambda n:lo<=n<=hi
    parts=[];warnings=[];size=0;count=0
    def add(tag,text):
        nonlocal size
        if not text.strip():return
        entry='〔'+tag+'〕\n'+text.strip()
        size+=len(entry)+2
        if size>130000: raise ValueError('选取内容超过 13 万字符，请缩小页码、段落或行号范围')
        parts.append(entry)
    if ext in ('.docx','.xlsx'):
        with zipfile.ZipFile(buf) as z:
            if sum(f.file_size for f in z.infolist())>300000000:raise ValueError('文档解压后过大，请拆分')
        buf.seek(0)
    if ext=='.pdf':
        import pymupdf as pdf
        from PIL import Image
        with pdf.open(stream=buf.getvalue(),filetype='pdf') as doc:
            if doc.needs_pass: raise ValueError('加密 PDF 无法读取')
            count=len(doc);scans=0
            for i in range(lo-1,min(count,hi)):
                page=doc[i]
                text=page.get_text('text',sort=True)
                tag='PDF 第'+str(i+1)+'页'
                if b.get('forceOCR') or (len(text.strip())<12 and page.get_images()):
                    scans+=1
                    if scans>20:raise ValueError('请每次选取不超过 20 页扫描件')
                    scale=min(2.5,3200/max(page.rect.width,page.rect.height))
                    pix=page.get_pixmap(matrix=pdf.Matrix(scale,scale),colorspace=pdf.csRGB,alpha=False)
                    text=ocr(Image.frombytes('RGB',(pix.width,pix.height),pix.samples))
                    tag+=' · OCR 待核对'
                if not text.strip():warnings.append('第'+str(i+1)+'页无文字')
                add(tag,text)
        warnings.append('页码为 PDF 文件序号，图形和多栏顺序需核对。')
    elif ext=='.docx':
        from docx import Document
        from docx.text.paragraph import Paragraph
        doc=Document(buf)
        for obj in doc.iter_inner_content():
            count+=1
            if not selected(count):continue
            if isinstance(obj,Paragraph): add('Word 段落 '+str(count),obj.text)
            else:
                for i,row in enumerate(obj.rows,1):
                    add('Word 表格块 '+str(count)+' 行 '+str(i),' | '.join(c.text for c in row.cells))
        warnings.append('正文段落、空段和表格按文档顺序计数，不含页眉、批注及图片。')
    elif ext=='.xlsx':
        from openpyxl import load_workbook
        from openpyxl.utils import get_column_letter
        wb=load_workbook(buf,read_only=True,data_only=False,keep_links=False)
        sheets=[w for w in wb if w.sheet_state=='visible' and (not b.get('sheet') or w.title==b['sheet'])]
        if not sheets:raise ValueError('未找到指定的可见工作表')
        for ws in sheets:
            count=max(count,ws.max_row or 0)
            if (ws.max_column or 0)>1000:raise ValueError('表格超宽，请先另存所需列')
            for idx,row in enumerate(ws.iter_rows(min_row=lo,max_row=min(hi,ws.max_row or hi),values_only=True),lo):
                fields=[get_column_letter(j)+'='+str(v) for j,v in enumerate(row,1) if v is not None]
                if fields:add(ws.title+' 行 '+str(idx),' | '.join(fields))
        wb.close()
        warnings.append('只提取可见工作表，公式按原式显示，未重新计算。')
    elif ext in ('.png','.jpg','.jpeg','.bmp','.tif','.tiff','.webp'):
        from PIL import Image
        im=Image.open(buf)
        if im.width*im.height>44000000:raise ValueError('图片尺寸过大')
        count=getattr(im,'n_frames',1)
        if min(hi,count)-lo>=20:raise ValueError('每次最多 20 帧')
        for n in range(lo,min(hi,count)+1):
            im.seek(n-1)
            add('图像 '+str(n)+' · OCR 待核对',ocr(im))
    else:
        raw=buf.getvalue()
        try:text=raw.decode('utf-8-sig')
        except UnicodeDecodeError:text=raw.decode('gb18030')
        if '\0' in text:raise ValueError('非纯文本文件')
        lines=text.splitlines()
        count=len(lines)
        add('文本行 '+str(lo)+'–'+str(min(hi,count)),'\n'.join(lines[lo-1:hi]))
    if not parts:raise ValueError('所选范围没有可提取的文字，总页/段/行数 '+str(count))
    data='\n\n'.join(parts)
    if 'OCR 待核对' in data:warnings.append('OCR 仅提取文字，请核对数字、小数点、单位和断词，不能据此判读图形。')
    return dict(text=data,warnings=warnings[:8],count=count)

def clean(s):
    return re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]','',str(s))

def sections(t):
    yield '任务目标',t['title']
    for i,o in enumerate(t['outputs']):
        yield ('单模型直达结果（未经模型复审）' if t.get('route',{}).get('path')=='direct' else ['规划','稿件','审核意见'][i])+' · '+t['models'][i],o['text']
    for r in t.get('history',[]):
        yield '第 '+str(r['round'])+' 轮稿件',r['draft']['text']
        yield '第 '+str(r['round'])+' 轮审核',r['audit']['text']
        if r.get('feedback'):yield '人工修改要求',r['feedback']
    h=t.get('handoff')
    if h:
        yield '交接单 · 禁止事项','\n'.join(h['forbidden'])
        yield '交接单 · 验收标准','\n'.join(h['acceptance'])
        yield '交接单 · 已完成事项',' → '.join(h['completed'])
        yield '交接单 · 待解决问题','\n'.join(h['issues']) or '暂无记录'
        yield '交接单 · 精简回执','\n'.join(r['label']+' · '+r['model']+' · '+r['scope']+' · '+r['summary']+' · SHA-256 '+r['hash'] for r in h['receipts'])
        yield '原文证据索引','提交文本 SHA-256 '+h['sourceHash']+'\n'+'\n'.join(
            '[{id}] {file} · {locator} · UTF-16 偏移 [{start},{end}) · SHA-256 {hash}'.format(**e) for e in h['evidence'])
    yield '提交材料与定位',t['source']

def render(t,fmt):
    from datetime import datetime
    meta=t.get('research',{})
    title=meta.get('template') or '科研任务'
    status={'done':'人工已通过','review':'待人工审核','rejected':'已驳回'}.get(t['status'],'未完成')
    info='  ·  '.join([meta.get('project') or '独立任务',t['id'][:8],status,'第 '+str(t.get('round',1))+' 轮'])
    output=io.BytesIO()
    if fmt=='docx':
        from docx import Document
        from docx.shared import Pt,Cm,RGBColor
        from docx.oxml.ns import qn
        d=Document()
        sec=d.sections[0];sec.page_height=Cm(29.7);sec.page_width=Cm(21)
        sec.left_margin=sec.right_margin=Cm(2.4)
        for name in ('Normal','Title','Heading 1','Heading 2'):
            style=d.styles[name]
            style.font.name='Calibri'
            style._element.get_or_add_rPr().rFonts.set(qn('w:eastAsia'),'宋体' if name=='Normal' else '微软雅黑')
            if name=='Normal':
                style.font.size=Pt(11)
                style.paragraph_format.line_spacing=1.4
                style.paragraph_format.space_after=Pt(5)
        sec.footer.paragraphs[0].text='三体监工台   /   '+info
        d.add_heading(clean(title),0)
        d.add_paragraph(clean(info))
        for heading,body in sections(t):
            if heading=='提交材料与定位':d.add_page_break()
            d.add_heading(clean(heading),1)
            lines=clean(body).splitlines()
            table=None
            for line in lines:
                line=line.strip()
                if not line:continue
                if line.startswith('|') and line.endswith('|') and 2<=line.count('|')<=9:
                    cells=[x.strip() for x in line[1:-1].split('|')]
                    if all(re.fullmatch(r':?-{2,}:?',c) for c in cells):continue
                    if table is None or len(table.columns)!=len(cells):
                        table=d.add_table(rows=0,cols=len(cells));table.style='Light Shading Accent 1'
                    for cell,v in zip(table.add_row().cells,cells):cell.text=v
                    continue
                table=None
                if re.match(r'^#{1,5} ',line):d.add_heading(line.lstrip('# '),2)
                else:
                    p=d.add_paragraph()
                    for n,part in enumerate(line.split('**')):p.add_run(part).bold=bool(n%2)
        d.save(output)
    elif fmt=='xlsx':
        from openpyxl import Workbook
        from openpyxl.styles import Font,PatternFill,Alignment
        from openpyxl.utils import get_column_letter
        wb=Workbook();wb.remove(wb.active)
        def sheet(name,headers,widths):
            ws=wb.create_sheet(name)
            ws.freeze_panes='A2';ws.sheet_view.showGridLines=False
            for j,w in enumerate(widths,1):ws.column_dimensions[get_column_letter(j)].width=w
            def put(*values):
                r=ws.max_row+1 if ws['A1'].value else 1
                length=1
                for i,v in enumerate(values,1):
                    value=clean(v if v is not None else '')
                    cell=ws.cell(r,i,value)
                    if isinstance(v,(int,float)) and not isinstance(v,bool):cell.value=v
                    else:cell.data_type='s'
                    cell.fill=PatternFill('solid',fgColor='164867' if r==1 else ('EEF6FA' if r%2==0 else 'FFFFFF'))
                    cell.font=Font(name='Microsoft YaHei',size=10,bold=r==1,color='FFFFFF' if r==1 else '17364B')
                    cell.alignment=Alignment(vertical='center',wrap_text=True)
                    length=max(length,sum(1+len(x)*2//widths[i-1] for x in value.splitlines()))
                ws.row_dimensions[r].height=min(400,18*length+10)
            put(*headers)
            return put
        put=sheet('任务与稿件',['项目 / 环节','序号','内容'],[32,10,100])
        put(title,1,info)
        evidence=sheet('核查表',['来源环节','字段 1','字段 2','字段 3','字段 4','其他字段'],[28,28,32,38,38,44])
        for section,text in sections(t):
            for n,line in enumerate(text.splitlines(),1):
                if not line.strip():continue
                for j in range(0,len(line),680):put(section,n,line[j:j+680])
                if line.strip().startswith('|') and line.strip().endswith('|') and not re.fullmatch(r'[| :\-]+',line.strip()):
                    fields=[x.strip() for x in line.strip()[1:-1].split('|')]
                    if len(line)<32000:evidence(section,*((fields+['']*4)[:4]),' | '.join(fields[4:]))
        log=sheet('调用记录',['轮次','阶段','模型','开始时间','输入 tokens','输出 tokens','状态'],[10,16,35,27,17,17,50])
        for a in t['attempts']:
            u=a.get('usage') or {}
            log(a.get('round',1),('单模型直达' if t.get('route',{}).get('path')=='direct' else ['规划','阅读写作','审核'][a['step']]),a['model'],datetime.fromtimestamp(a['start']/1000).strftime('%Y-%m-%d %H:%M:%S') if a.get('start') else '未知',u.get('input_tokens','未知'),u.get('output_tokens','未知'),a.get('error') or '完成')
        for ws in wb:ws.auto_filter.ref=ws.dimensions
        wb.save(output)
    return output.getvalue()

if __name__=='__main__':
    data=json.load(sys.stdin)
    try:
        if sys.argv[1]=='read':print(json.dumps(extract(data),ensure_ascii=False))
        else:sys.stdout.buffer.write(render(data,sys.argv[1]))
    except Exception as exc:
        print(str(exc)[:220] if isinstance(exc,ValueError) else '处理失败，请检查格式、文件锁或加密状态。'+type(exc).__name__,file=sys.stderr)
        sys.exit(1)
