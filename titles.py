from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
from reportlab.graphics.barcode import qr

TARGET=Path('titles')
TARGET.mkdir(exist_ok=True)
W,H=900,1600
SANS='/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf'
BOLD='/usr/share/fonts/truetype/noto/NotoKufiArabic-Bold.ttf'
LATIN='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
IVORY='#f7f1e4'
GLINT='#ddc3a4'

def shade(stops):
    p=Image.new('RGBA',(1,H))
    for (start,a),(end,b) in zip(stops,stops[1:]):
        for y in range(start,end):
            opacity=round(a+(b-a)*(y-start)/max(1,end-start))
            p.putpixel((0,y),(9,14,19,opacity))
    return p.resize((W,H))

def label(d,text,x,y,size,color=IVORY,face=SANS,anchor='mm',direction='rtl'):
    f=ImageFont.truetype(face,size)
    d.text((x,y),text,font=f,fill=color,anchor=anchor,direction=direction,language='ar' if direction=='rtl' else 'en',stroke_width=1,stroke_fill='#202427')

def lower(key,place,subject):
    img=shade([(0,0),(1120,0),(1311,85),(1470,151),(H,194)])
    draw=ImageDraw.Draw(img)
    draw.line((73,1325,137,1325),fill=GLINT,width=2)
    label(draw,place,78,1364,27,GLINT,anchor='lm')
    english=subject.isascii()
    label(draw,subject,73,1434,62 if english else 51,face=LATIN if english else BOLD,anchor='lm',direction='ltr' if english else 'rtl')
    img.save(TARGET/f'{key}.png')

def opening():
    img=shade([(0,38),(820,0),(1140,64),(1330,172),(H,219)])
    d=ImageDraw.Draw(img)
    label(d,'الرافعية',450,1156,31,GLINT)
    label(d,'صراع الجو والبحر',450,1259,93,face=BOLD)
    d.line((405,1357,495,1357),fill=GLINT,width=2)
    img.save(TARGET/'opening.png')

def ending():
    img=shade([(0,73),(390,92),(750,174),(1260,209),(H,233)])
    d=ImageDraw.Draw(img)
    label(d,'قريبًا في عالم الجوف',450,398,33,GLINT)
    label(d,'الرافعية',450,523,123,face=BOLD)
    code=qr.QrCodeWidget('https://rafaya.vamosx.workers.dev/',barLevel='Q')
    code.draw()
    modules=code.qr.modules
    pixel=10
    width=(len(modules)+8)*pixel
    x=(W-width)//2
    y=678
    d.rectangle((x,y,x+width-1,y+width-1),fill='white')
    for row,line in enumerate(modules):
        for col,black in enumerate(line):
            if black:
                u=x+(col+4)*pixel
                v=y+(row+4)*pixel
                d.rectangle((u,v,u+pixel-1,v+pixel-1),fill='#0c1015')
    label(d,'امسح الرمز والعب الرافعية',450,1145,36)
    img.save(TARGET/'ending.png')

for key,place,subject in [
 ('climb','الايطرية','صراع الجو والبحر'),
 ('f15','الطيران','F-15'),
 ('prop','الطيران','سبيتفاير'),
 ('b2','الطيران','B-52'),
 ('toma-launch','البارجة','توماهوك'),
 ('kasir-launch','الغواصة','الكاسر'),
]:
    lower(key,place,subject)
ending()
