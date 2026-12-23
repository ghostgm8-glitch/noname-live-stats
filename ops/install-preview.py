"""Forced SSH command for the Preview-only user. No shell, port forwarding or sudo."""
import json,os,sys,tarfile,tempfile,pathlib,re
root=pathlib.Path.home()/'builds'
root.mkdir(mode=0o700,exist_ok=True)
target=pathlib.Path(tempfile.mkdtemp(dir=root))
size=0
with tarfile.open(fileobj=sys.stdin.buffer,mode='r|') as t:
 for f in t:
  if not (f.isfile() or f.isdir()):raise ValueError('type')
  size+=f.size
  if size>100_000_000:raise ValueError('size')
  t.extract(f,target,filter='data')
m=json.loads((target/'preview.json').read_text())
if m.get('environment')!='preview' or m.get('offline') is not False or not re.fullmatch('[a-f0-9]{40}',m['commit']):raise ValueError('metadata')
if (target/'public-v1.json').exists():raise ValueError('snapshot')
for f in target.rglob('*'):
 if f.is_file() and re.search(rb'odswnpydcbkqveqyulbi|d4evqqehmqkulibcirir',f.read_bytes()):raise ValueError('production')
next_link=root/(target.name+'-next')
next_link.symlink_to(target)
os.replace(next_link,root/'current')
