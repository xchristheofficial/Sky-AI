"""Build local installers from this Vite distribution. Run between two npm run build calls.
Needs Go, NSIS, rsrc, Pillow, dpkg-deb, GTK3/WebKitGTK 4.1 development libraries
and macOS SDK compilers (SKY_CC_DARWIN_AMD64 and SKY_CC_DARWIN_ARM64).
"""
from pathlib import Path
import os, io, re, plistlib, shutil, struct, subprocess, tempfile, zipfile
from PIL import Image, ImageDraw

src = Path(__file__).resolve().parent
root = src.parent
public = root / 'public'
output = public / 'desktop'
output.mkdir(exist_ok=True)


def run(*args, cwd=root, **env):
    subprocess.run(args, cwd=cwd, env={**os.environ, **env}, check=True)


def logo():
    svg = subprocess.check_output(['node','-e',"require('sharp')('public/favicon.svg',{density:1800}).resize(708).png().toBuffer().then(b=>process.stdout.write(b))"],cwd=root)
    icon = Image.new('RGBA',(1024,1024),'white')
    icon.alpha_composite(Image.open(io.BytesIO(svg)).convert('RGBA'), (158,158))
    for n in (192,512):
        icon.resize((n,n),Image.Resampling.LANCZOS).save(public/f'sky-{n}.png')
    mask=Image.new('L',(1024,1024),0)
    ImageDraw.Draw(mask).rounded_rectangle((0,0,1023,1023),radius=230,fill=255)
    icon.putalpha(mask)
    return icon


def universal(arm,x64):
    # Mach-O fat header. Keep the original linker-signed slices intact.
    image=bytearray(struct.pack('>II',0xcafebabe,2))
    payload=bytearray()
    for arch,subtype,path in [(0x01000007,3,x64),(0x0100000c,0,arm)]:
        data=path.read_bytes()
        offset=((48+len(payload)+16383)//16384)*16384
        image+=struct.pack('>IIIII',arch,subtype,offset,len(data),14)
        payload+=bytes(offset-48-len(payload))+data
    return image+payload


def build(stage):
    icon=logo()
    for f in src.glob('*.go'): shutil.copy(f,stage)
    web=stage/'web'
    web.mkdir()
    shutil.copytree(root/'dist/assets',web/'assets')
    for ext in ('*.webp','*.png','*.svg'):
        for f in public.glob(ext): shutil.copy(f,web)
    html=(root/'dist/index.html').read_text()
    js=re.search(r'<script type="module"[^>]*src="(/assets/[^" ]+\.js)"',html).group(1)
    css=re.search(r'<link rel="stylesheet"[^>]*href="(/assets/[^" ]+\.css)"',html).group(1)
    # The native window runs only the packaged React bundle, never remote scripts.
    (web/'index.html').write_text(f'''<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="sky-desktop" content="__SKY_WINDOW__"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="/sky-192.png"><title>Sky AI</title><link rel="stylesheet" href="{css}"></head><body><div id="root"></div><script type="module" src="{js}"></script></body></html>''')
    (stage/'go.mod').write_text('module app.skyai.desktop\n\ngo 1.24.0\n\nrequire github.com/wailsapp/wails/v2 v2.10.2\n')
    run('go','mod','tidy',cwd=stage)
    tags='desktop,production,webkit2_41,wv2runtime.embed'
    def compile(osname,arch,name):
        flags='-s -w' + (' -H=windowsgui' if osname=='windows' else '')
        env={'GOOS':osname,'GOARCH':arch,'CGO_ENABLED':'0' if osname=='windows' else '1'}
        if osname=='darwin':
            env.update(CC=os.environ['SKY_CC_DARWIN_'+arch.upper()],CGO_LDFLAGS='-O2 -g -framework UniformTypeIdentifiers')
        run('go','build','-tags',tags,'-trimpath','-ldflags',flags,'-o',str(name),'.',cwd=stage,**env)
    go=Path(subprocess.check_output(['go','env','GOROOT'],text=True).strip())
    notices=stage/'Notices.txt'
    with notices.open('w') as out:
        out.write('Sky AI Desktop\n\nGo\n'+(go/'LICENSE').read_text())
        modules=subprocess.check_output(['go','list','-m','-f','{{.Dir}}','all'],cwd=stage,text=True)
        for directory in modules.splitlines():
            if not directory: continue
            license=next((p for p in Path(directory).glob('LICENSE*') if p.is_file()),None)
            if license: out.write('\n\n'+license.parent.name+'\n'+license.read_text(errors='ignore'))
        for license in sorted((root/'node_modules').glob('**/LICENSE*')):
            if license.is_file() and license.stat().st_size<65000 and len(license.relative_to(root/'node_modules').parts)<4:
                out.write('\n\n'+license.parent.name+'\n'+license.read_text(errors='ignore'))
    icon.save(stage/'Sky.ico',sizes=[(n,n) for n in (16,24,32,48,64,128,256)])
    run('rsrc','-arch','amd64','-ico','Sky.ico','-o','sky_windows_amd64.syso',cwd=stage)
    run('go','test','-tags',tags,'-trimpath','-v','.',cwd=stage,CGO_ENABLED='1')
    compile('windows','amd64','Sky AI.exe')
    shutil.copy(src/'setup.nsi',stage)
    run('makensis','-V2','setup.nsi',cwd=stage)
    shutil.copy(stage/'Sky-AI-Setup.exe',output)
    mac=stage/'Sky AI.app'/'Contents'
    (mac/'MacOS').mkdir(parents=True)
    (mac/'Resources').mkdir()
    shutil.copy(notices,mac/'Resources')
    icon.save(mac/'Resources'/'Sky.icns')
    with (mac/'Info.plist').open('wb') as f:
        plistlib.dump({'CFBundleExecutable':'SkyAI','CFBundleName':'Sky AI','CFBundleDisplayName':'Sky AI','CFBundlePackageType':'APPL','CFBundleIdentifier':'app.skyai.desktop','CFBundleIconFile':'Sky.icns','CFBundleVersion':'5','CFBundleShortVersionString':'1.0.4','LSMinimumSystemVersion':'12.0','NSHighResolutionCapable':True,'NSMicrophoneUsageDescription':'Use your microphone for Sky AI voice conversations.'},f)
    for arch in ['amd64','arm64']: compile('darwin',arch,arch)
    executable=mac/'MacOS'/'SkyAI'
    executable.write_bytes(universal(stage/'arm64',stage/'amd64'))
    executable.chmod(0o755)
    with zipfile.ZipFile(output/'Sky-AI-macOS.zip','w',zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
        for f in mac.rglob('*'):
            if f.is_file(): archive.write(f, f.relative_to(stage))
    deb=stage/'deb'
    for name in ['DEBIAN','usr/bin','usr/share/applications','usr/share/icons/hicolor/512x512/apps','usr/share/doc/sky-ai']: (deb/name).mkdir(parents=True,exist_ok=True)
    compile('linux','amd64',deb/'usr/bin/sky-ai')
    icon.resize((512,512),Image.Resampling.LANCZOS).save(deb/'usr/share/icons/hicolor/512x512/apps/sky-ai.png')
    shutil.copy(notices,deb/'usr/share/doc/sky-ai/copyright')
    (deb/'DEBIAN/control').write_text('''Package: sky-ai
Version: 1.0.4
Architecture: amd64
Maintainer: Sky AI Desktop
Section: utils
Priority: optional
Depends: libwebkit2gtk-4.1-0 (>= 2.40), libgtk-3-0t64 | libgtk-3-0, xdg-utils
Description: Sky AI desktop client with SkyAct
 Runs in its own window using the system WebKit runtime.
''')
    (deb/'usr/share/applications/sky-ai.desktop').write_text('''[Desktop Entry]
Name=Sky AI
Comment=Chat and work with SkyAct
Exec=/usr/bin/sky-ai
StartupWMClass=sky-ai
Icon=sky-ai
Type=Application
Terminal=false
Categories=Office;Utility;
''')
    run('dpkg-deb','--build','--root-owner-group','-Zxz','-z6',deb,output/'sky-ai-amd64.deb')

if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='sky-desktop-') as d: build(Path(d))
