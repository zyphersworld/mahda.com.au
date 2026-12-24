"""Gathers every language's files into public/ for the translator-files Worker, and writes catalog.js for the page.

sources.json pins what is fetched, by address and SHA-256. `python build.py pin` rewrites it from Mozilla's current list
(models.json) and languages.json; without `pin`, anything that doesn't match stops the build.
Mozilla's word shortlists are left out: on the short sentences people speak they cost more in quality than they save in time.
Needs: pip install onnx==1.24.0 onnxsim==0.9.0."""
import concurrent.futures as cf, gzip, hashlib, io, json, os, shutil, sys, tarfile, urllib.request
import onnx, onnxsim
from onnx.utils import Extractor

HERE = os.path.dirname(os.path.abspath(__file__))
OUT, CACHE = os.path.join(HERE, 'public'), os.environ.get('CACHE', os.path.join(HERE, '.cache'))
MOZ = 'https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data/'
SHERPA = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-%s-int8.tar.bz2'
ESPEAK = 'https://registry.npmjs.org/espeak-phonemizer/-/espeak-phonemizer-0.2.0.tgz'
LIMIT = 24 * 1024 * 1024  # a Worker's file can be 25 MiB at most
sha = lambda b: hashlib.sha256(b).hexdigest()

def fetch(url):
    path = os.path.join(CACHE, hashlib.sha256(url.encode()).hexdigest())
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True)
        for attempt in range(4):
            try:
                data = urllib.request.urlopen(url, timeout=120).read(); break
            except Exception:
                if attempt == 3: raise
        with open(path + '.part%d' % os.getpid(), 'wb') as f: f.write(data)
        os.replace(path + '.part%d' % os.getpid(), path)
    return open(path, 'rb').read()

def pick(models, kind=None):
    """The smallest model within 0.02 of the best score, among released ones that a phone can run."""
    if kind: return next(m for m in models if m['architecture'] == kind) # languages.json says so: the others got simple sentences wrong
    small = [m for m in models if m['architecture'] in ('tiny', 'base-memory')]
    small = [m for m in small if 'Release' in (m['releaseStatus'] or '')] or small
    score = lambda m: (m.get('metrics') or {}).get('flores200-plus', {}).get('comet22') or 0
    best = max(map(score, small))
    return min((m for m in small if score(m) >= best - 0.02), key=lambda m: m['files']['model'].get('uncompressedSize', 9e9))

def pin():
    models, langs = json.load(open(os.path.join(HERE, 'models.json')))['models'], json.load(open(os.path.join(HERE, 'languages.json')))
    want = {ESPEAK: None}
    out = {'languages': {}}
    for lang, about in langs.items():
        entry = out['languages'][lang] = {'from-en': {}, 'to-en': {}}
        code = about.get('model', lang) # Mozilla's name for it, where it differs
        for way, key in (('from-en', 'en-' + code), ('to-en', code + '-en')):
            f = pick(models[key], about.get(way))['files']
            entry[way] = {'model': f['model']['path'], 'vocabs': [f[v]['path'] for v in ('vocab', 'srcVocab', 'trgVocab') if v in f]}
            for p in [entry[way]['model'], *entry[way]['vocabs']]: want[MOZ + p] = None
        if 'voice' in about: entry['voice'] = about['voice']; want[SHERPA % about['voice']] = None
    with cf.ThreadPoolExecutor(12) as pool: want = dict(zip(want, pool.map(lambda u: sha(fetch(u)), want)))
    out['sha256'] = want
    json.dump(out, open(os.path.join(HERE, 'sources.json'), 'w'), indent=1)

def split(data):
    """A Piper voice in two: text to sound frames, and frames to samples."""
    m, ok = onnxsim.simplify(onnx.load_from_string(data)); assert ok
    made = {o: n for n in m.graph.node for o in n.output}
    conv = next(n for n in m.graph.node if n.op_type == 'ConvInteger' and any(x.startswith('dec.conv_pre.weight') for x in n.input))
    z, audio, e = made[conv.input[0]].input[0], m.graph.output[0].name, Extractor(m)
    parts = []
    for g in (e.extract_model([i.name for i in m.graph.input], [z]), e.extract_model([z], [audio])):
        for old, new in ((z, 'z'), (audio, 'audio')):
            for n in g.graph.node:
                for l in (n.input, n.output):
                    for i, x in enumerate(l):
                        if x == old: l[i] = new
            for v in [*g.graph.input, *g.graph.output]:
                if v.name == old: v.name = new
        del g.graph.value_info[:]
        parts.append(g.SerializeToString())
    return parts

def main():
    src = json.load(open(os.path.join(HERE, 'sources.json')))
    def got(url):
        data = fetch(url)
        if sha(data) != src['sha256'][url]: raise SystemExit('changed at its source: ' + url)
        return data
    shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
    def put(name, data):
        """Writes one file, in parts if it is too big, each named after what is in it. Returns [[path, bytes], ...]."""
        done = []
        for i in range(0, len(data), LIMIT):
            part = data[i:i + LIMIT]; path = f'{name}.{sha(part)[:10]}'
            with open(os.path.join(OUT, path), 'wb') as f: f.write(part)
            done.append([path, len(part)])
        return done
    pack = lambda data: gzip.compress(data, 9, mtime=0)
    with tarfile.open(fileobj=io.BytesIO(got(ESPEAK))) as t:
        read = lambda p: t.extractfile('package/dist/data/' + p).read()
        sounds, about = read('data.data'), json.loads(read('manifest.json')); russian = read('ru.data')
    def espeak(code):
        code = code.lower(); every = about['data']['files']
        keep = {k for k in every if k in ('intonations', 'phondata', 'phonindex', 'phontab') or k == {'nb': 'no'}.get(code, code.split('-')[0]) + '_dict' or (k.startswith('lang/') and k.split('/')[-1].lower() == code)}
        files, data = {}, b''
        for k in sorted(keep):
            v = every[k]; files[k] = {'offset': len(data), 'length': v['length']}; data += sounds[v['offset']:v['offset'] + v['length']]
        if code == 'ru': files['ru_dict'] = {'offset': len(data), 'length': len(russian)}; data += russian
        assert any(k.endswith('_dict') for k in files) and any(k.startswith('lang/') for k in files), code
        return {'data': {'files': files}, 'voices': [code], 'russianVoices': []}, data
    def language(item):
        lang, s = item; entry = {}
        for way, short in (('from-en', 'out'), ('to-en', 'in')):
            f = s[way]; base = f'{lang}-{short}'
            entry[short] = {'model': put(base + '-model', got(MOZ + f['model'])), 'vocabs': [put(base + '-vocab', got(MOZ + v)) for v in f['vocabs']]}
        if 'voice' in s:
            name = s['voice']
            with tarfile.open(fileobj=io.BytesIO(got(SHERPA % name))) as t:
                file = lambda end: t.extractfile(next(m for m in t.getmembers() if m.name.endswith(end))).read()
                j, model = json.loads(file('.onnx.json')), file('.onnx')
            files, data = espeak(j['espeak']['voice']); enc, dec = split(model); i = j['inference']
            voice = {'espeak': files, 'ids': {k: v[0] for k, v in j['phoneme_id_map'].items()}, 'speak': j['espeak']['voice'], 'rate': j['audio']['sample_rate'], 'inference': {k: i[k] for k in ('noise_scale', 'length_scale', 'noise_w')}}
            entry['voice'] = {'about': put(lang + '-voice', pack(json.dumps(voice, ensure_ascii=False).encode())), 'sounds': put(lang + '-sounds', pack(data)), 'enc': put(lang + '-enc', pack(enc)), 'dec': put(lang + '-dec', pack(dec))}
        return lang, entry
    items = list(src['languages'].items())
    if os.environ.get('ONLY'): items = [x for x in items if x[0] in os.environ['ONLY'].split(',')]
    with cf.ThreadPoolExecutor(4) as pool: catalog = dict(pool.map(language, items))
    with open(os.path.join(OUT, '_headers'), 'w') as f: f.write('/*\n  Access-Control-Allow-Origin: *\n  Cache-Control: public, max-age=31536000, immutable\n  X-Robots-Tag: noindex\n')
    text = '// Made by files/build.py: every language\'s files and their sizes in bytes.\nexport default ' + json.dumps(catalog, separators=(',', ':')) + ';\n'
    open(os.path.join(HERE, 'catalog.js'), 'w').write(text)
    n = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
    print(len(catalog), 'languages,', len(os.listdir(OUT)), 'files,', round(n / 1e6), 'MB')

pin() if sys.argv[1:] == ['pin'] else main()
