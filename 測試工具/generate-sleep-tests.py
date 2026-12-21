# 重現用：需 ffmpeg、ImageMagick（magick）；不使用網路或外部模型。
# 素材與改作均 CC BY-SA 4.0，詳見 app/videos/來源與授權.md。
import subprocess
from pathlib import Path
import tempfile
root=Path(__file__).resolve().parents[1]
outdir=root/'app/videos/tests'
outdir.mkdir(parents=True,exist_ok=True)
work=Path(tempfile.mkdtemp(prefix='bb-sleep-tests-'))
for bpm in [24,36]:
 expr=f'4*sin(2*PI*T*{bpm}/60)*exp(-pow((X-W*0.48)/(W*0.25),8)-pow((Y-H*0.52)/(H*0.23),8))'
 label=str(work/f'still-{bpm}.png')
 subprocess.run(['magick',str(root/'app/videos/dog_sleep_01.jpg'),'-resize','256x','-gravity','North','-background','#241b16','-splice','0x30','-font','Helvetica','-fill','white','-pointsize','11','-annotate','+0+9',f'SYNTHETIC TEST - {bpm} cycles/min',label],check=True)
 filt=f"format=yuv420p,geq=lum='lum(X,Y+{expr})':cb='cb(X,Y)':cr='cr(X,Y)'"
 cmd=['ffmpeg','-v','error','-y','-loop','1','-framerate','10','-i',label,'-vf',filt,'-t','60','-r','10','-an','-c:v','libx264','-crf','22','-movflags','+faststart',str(root/f'app/videos/tests/sleep_test_{bpm}.mp4')]
 subprocess.run(cmd,check=True);print('generated',bpm,flush=True)

# 真實影像四倍速／重複剪接壓力測試，沒有人工呼吸真值。
label=str(work/'speed-label.png')
subprocess.run(['magick','-size','480x30','canvas:#241b16','-gravity','Center','-font','Helvetica','-fill','white','-pointsize','12','-annotate','0','SYNTHETIC TEST - 4x speed, repeated clip',label],check=True)
fast=str(work/'cat-speed4.mp4')
subprocess.run(['ffmpeg','-v','error','-y','-stream_loop','11','-i',str(root/'app/videos/cat_sleep_01.mp4'),'-vf','setpts=PTS/4,fps=30,scale=480:-2','-t','60','-an','-c:v','libx264','-crf','24','-movflags','+faststart',fast],check=True)
subprocess.run(['ffmpeg','-v','error','-y','-i',fast,'-i',label,'-filter_complex','[0:v][1:v]overlay=0:0','-an','-c:v','libx264','-crf','24','-movflags','+faststart',str(outdir/'cat_accelerated_4x.mp4')],check=True)
for name in ['sleep_test_24','sleep_test_36','cat_accelerated_4x']:
 subprocess.run(['ffmpeg','-v','error','-y','-i',str(outdir/(name+'.mp4')),'-frames:v','1',str(outdir/(name+'.jpg'))],check=True)
import shutil
shutil.rmtree(work)
