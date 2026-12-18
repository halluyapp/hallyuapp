"""Render Hallyu's silent vertical motion concept. Requires Pillow and imageio-ffmpeg."""
import math, subprocess
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import imageio_ffmpeg

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets/campaign/hallyu-motion-draft.mp4'
W,H,FPS = 540,960,12
font = ROOT/'assets/fonts/Pretendard-Bold.otf'
regular = ROOT/'assets/fonts/Pretendard-Medium.otf'
serif = ROOT/'assets/fonts/PlayfairDisplay-Bold.ttf'
F=lambda p,s: ImageFont.truetype(str(p),s)
small=F(regular,18); label=F(font,19); body=F(regular,24); title=F(serif,52); worlds=F(font,27)
scenes=[
 (0,6,'THE FEELING',['Some stories','stay with you.'],'A place for everything they inspire.'),
 (6,12,'13 WORLDS',['A world for','every story.'],'K-Dramas  ·  C-Dramas  ·  Anime  ·  Hollywood'),
 (12,18,'EXPLORE FURTHER',['More worlds.','More to love.'],'Thai  ·  J-Dramas  ·  Taiwanese  ·  Pinoy'),
 (18,24,'STORIES WITHOUT BORDERS',['Stories travel.','So can you.'],'Indian  ·  Turkish  ·  Latin  ·  European  ·  Global'),
 (24,30,'DISCOVER',['Find your next','obsession.'],'Explore worlds, genres and cross-world hubs.'),
 (30,36,'CONNECT',['Your people','are here.'],'Posts  ·  Reactions  ·  Communities  ·  Messages'),
 (36,42,'EXPERIENCE TOGETHER',['Every moment','hits different.'],'Episode rooms  ·  Events  ·  Watch parties'),
 (42,48,'YOUR LIBRARY',['Keep what','you love.'],'Watchlists  ·  Diary  ·  Collections  ·  Books'),
 (48,54,'CREATE & EXPLORE',['Make the','story yours.'],'Create and share  ·  Meet Nari'),
 (54,60,'HALLYU',['Every world','has a story.'],'Yours has a home.')]
# Pre-render atmospheric background for speed.
bg=Image.new('RGB',(W,H),(7,6,13)); glow=Image.new('RGBA',(W,H)); gd=ImageDraw.Draw(glow)
gd.ellipse((-250,350,310,910),fill=(156,13,70,100)); gd.ellipse((260,-160,790,380),fill=(79,38,135,100)); glow=glow.filter(ImageFilter.GaussianBlur(110)); bg=Image.alpha_composite(bg.convert('RGBA'),glow)
logo=Image.open(ROOT/'assets/branding/splash-mark.png').convert('RGB').crop((320,325,720,700)).resize ( (76,71) )
def centered(draw,y,text,f,fill):
 box=draw.textbbox((0,0),text,font=f); draw.text(((W-(box[2]-box[0]))/2,y),text,font=f,fill=fill)
def fittext(draw,y,text,f,fill):
 if draw.textlength(text,font=f)>W-60:
  words=text.split('  ·  '); lines=[]; line=''
  for word in words:
   test=(line+'  ·  '+word) if line else word
   if draw.textlength(test,font=f)>W-70 and line: lines.append(line); line=word
   else: line=test
  lines.append(line)
  for i,line in enumerate(lines): centered(draw,y+i*35,line,f,fill)
 else: centered(draw,y,text,f,fill)
cmd=[imageio_ffmpeg.get_ffmpeg_exe(),'-y','-f','rawvideo','-vcodec','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-','-an','-c:v','libx264','-preset','veryfast','-crf','22','-pix_fmt','yuv420p','-movflags','+faststart',str(OUT)]
p=subprocess.Popen(cmd,stdin=subprocess.PIPE,stderr=subprocess.DEVNULL)
for n in range(60*FPS):
 t=n/FPS
 start,end,tag,lines,sub=next(s for s in scenes if s[0]<=t<s[1]); u=t-start
 opacity=int(255*min(1,u/0.6,(end-t)/0.6))
 frame=bg.copy(); fx=Image.new('RGBA',(W,H)); d=ImageDraw.Draw(fx)
 # Fine orbital arcs drift across the canvas.
 for j in range(4):
  x=270+int(17*math.sin(t*.35+j)); y=440+int(12*math.cos(t*.25+j))
  r=160+j*36
  d.arc((x-r,y-r,x+r,y+r),start=(j*65+t*8)%360,end=(j*65+t*8+105)%360,fill=(235,64,125,35+j*5),width=1)
 frame=Image.alpha_composite(frame,fx)
 layer=Image.new('RGBA',(W,H)); d=ImageDraw.Draw(layer)
 centered(d,130,'HALLYU  /  '+tag,small,(240,137,171,opacity))
 d.rounded_rectangle((244,234,296,237),radius=2,fill=(237,48,105,opacity))
 offset=int(18*max(0,1-u/0.8))
 for i,line in enumerate(lines): centered(d,300+i*68+offset,line,title,(250,248,250,opacity))
 fittext(d,485,sub,body,(218,207,219,opacity))
 if start==54:
  centered(d,620,'YOUR WORLD. YOUR PEOPLE.',label,(249,247,250,opacity))
  centered(d,666,'HALLYU',F(font,48),(255,255,255,opacity))
 centered(d,850,'A HALLYU MOTION CONCEPT',small,(151,137,154,int(opacity*.75)))
 frame=Image.alpha_composite(frame,layer).convert('RGB'); p.stdin.write(frame.tobytes())
p.stdin.close(); code=p.wait()
if code: raise SystemExit(code)
print(OUT)
