"""bibtex.py : colours of the race bib: number, place and name of the game (Barlow Condensed, SIL OFL). Writes tex/bib.png."""
import os
from PIL import Image,ImageDraw,ImageFont
F=os.path.join(os.environ.get('RACER_FONTS') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../node_modules/@fontsource/barlow-condensed/files'),'barlow-condensed-latin-%s.woff')
im=Image.new('RGB',(2048,1024),'#f4f6f8'); d=ImageDraw.Draw(im)
for o in (0,1024):
    d.rectangle([o,0,o+1024,150],fill='#13244f'); d.rectangle([o,150,o+1024,166],fill='#ff4a22'); d.rectangle([o,850,o+1024,1024],fill='#13244f'); d.rectangle([o,836,o+1024,850],fill='#ff4a22')
    f=ImageFont.truetype(F%'800-normal',470); b=d.textbbox((0,0),'27',font=f); d.text((o+512-(b[0]+b[2])/2,495-(b[1]+b[3])/2),'27',font=f,fill='#0b1220')
    f=ImageFont.truetype(F%'700-normal',84); b=d.textbbox((0,0),'CORTINA',font=f); d.text((o+512-(b[0]+b[2])/2,196-(b[1]+b[3])/2),'CORTINA',font=f,fill='#13244f') ; b=d.textbbox((0,0),'ALPINE SKI PRO',font=f); d.text((o+512-(b[0]+b[2])/2,905-(b[1]+b[3])/2),'ALPINE SKI PRO',font=f,fill='#ffffff')
im.save('tex/bib.png')
