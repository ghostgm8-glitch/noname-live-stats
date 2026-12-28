import sys,json,re,hashlib,subprocess,pathlib,concurrent.futures,zipfile,os
if not __debug__: raise RuntimeError('Assertions required')
root=pathlib.Path('live')
root.mkdir()
def get(path):
 assert re.fullmatch('[a-zA-Z0-9._/-]+',path) and '..' not in path and not path.startswith('/')
 p=root/path;p.parent.mkdir(parents=True,exist_ok=True)
 d=subprocess.check_output(['curl','-fsS','--max-time','35','--retry','2','https://noname-stats.ru/'+path])
 assert d and (path.endswith('html') or b'<!doctype html' not in d[:30].lower()),path
 p.write_bytes(d);return d
head=get('build-info.json')
assert json.loads(head)==dict(version='3.9.0',commit='3fc5627743cf27ebb9418839730a5282170087ec',run='52111978071')
files=set(json.load(open(pathlib.Path(__file__).with_name('production-390-files.json'))))
with concurrent.futures.ThreadPoolExecutor(5) as pool:
 list(pool.map(get,sorted(files-{'build-info.json'})))
assert head==get('build-info.json')
h={p:hashlib.sha256((root/p).read_bytes()).hexdigest() for p in sorted(files)}
for k,v in json.loads(re.search('^const INTEGRITY = (.*);$',(root/'sw.js').read_text(),re.M)[1]).items():assert h[k.split('?')[0].removeprefix('./')]==v,k
with zipfile.ZipFile('production-390.zip','x',zipfile.ZIP_DEFLATED) as z:
 for f in h:z.write(root/f,'public/'+f)
 z.writestr('sha256.json',json.dumps(h,indent=2))
print('validated',len(files))

# Prove the recovery copy independently, without a deployment.
with zipfile.ZipFile('production-390.zip') as archive:
 assert archive.testzip() is None
 assert set(archive.namelist()) == {'public/'+f for f in files}|{'sha256.json'}
 restored=pathlib.Path('rehearsal')
 restored.mkdir()
 assert json.loads(archive.read('sha256.json'))==h
 for f in files:
  dest=restored/f
  dest.parent.mkdir(parents=True,exist_ok=True)
  dest.write_bytes(archive.read('public/'+f))
  assert hashlib.sha256(dest.read_bytes()).hexdigest()==h[f]
print('Restored',len(files),'SHA256',hashlib.sha256(pathlib.Path('production-390.zip').read_bytes()).hexdigest())
