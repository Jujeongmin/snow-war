# Generates every job in docs/stealth-ui/CODEX.md, one image each, in order.
#   python docs/stealth-ui/tools/generate.py [--only JOB] [--force] [--note "retry note"]
# Needs OPENAI_API_KEY. IMAGE_MODEL may name the model; otherwise the newest gpt-image model that answers is used.
import argparse, base64, json, os, pathlib, re, sys, time

HERE = pathlib.Path(__file__).resolve().parent
UI = HERE.parent                      # docs/stealth-ui
ROOT = UI.parent.parent               # repository root
DOC = UI / 'CODEX.md'
RAW = UI / 'out' / 'raw'
REFS = {'bigred': UI / 'refs' / 'ref-bigred.png', 'snowball': UI / 'refs' / 'ref-snowball.jpg'}
MODELS = [m for m in [os.environ.get('IMAGE_MODEL'), 'gpt-image-2', 'gpt-image-1.5', 'gpt-image-1'] if m]
MAGENTA = 'Background: one flat, pure magenta #FF00FF everywhere outside the artwork, with no shadow, gradient or texture on it. Do not use magenta anywhere in the artwork itself.'


def parse():
    text = DOC.read_text(encoding='utf-8')
    F = '`' * 3   # a code fence, spelled so this script can sit inside a markdown code block
    style = re.search(F + r'style\n(.*?)' + F, text, re.S).group(1).strip()
    jobs = []
    for m in re.finditer(r'### `([\w-]+)`\n' + F + r'meta\n(.*?)' + F + r'\n' + F + r'prompt\n(.*?)' + F, text, re.S):
        meta = {}
        for line in m.group(2).strip().splitlines():
            k, v = line.split(':', 1); meta[k.strip()] = v.strip()
        meta['refs'] = [r.strip() for r in meta.get('refs', '').split(',') if r.strip()]
        jobs.append({'id': m.group(1), **meta, 'prompt': m.group(3).strip()})
    return style, jobs


def ref_path(name, jobs):
    if name in REFS: return REFS[name]
    for j in jobs:
        if j['id'] == name: return ROOT / j['out']
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only'); ap.add_argument('--force', action='store_true'); ap.add_argument('--note', default='')
    a = ap.parse_args()
    from openai import OpenAI
    client = OpenAI()
    style, jobs = parse()
    RAW.mkdir(parents=True, exist_ok=True)
    log = open(UI / 'out' / 'generate-log.jsonl', 'a', encoding='utf-8')
    model_ok = None
    for j in jobs:
        if a.only and j['id'] != a.only: continue
        dst = RAW / (j['id'] + '.png')
        if dst.exists() and not a.force: print('skip', j['id']); continue
        transparent = j.get('background') == 'transparent'
        refs = []
        for r in j['refs']:
            p = ref_path(r, jobs)
            if p and p.exists(): refs.append(p)
            else: print('  (missing reference %s, going on without it)' % r)
        prompt = style + '\n\n' + j['prompt'] + ('\n\nRETRY NOTE: ' + a.note if a.note else '')
        size = j.get('size', '1024x1024')
        tried = [model_ok] if model_ok else MODELS
        done = False
        for model in tried:
            for use_bg in ([True, False] if transparent else [False]):
                kw = dict(model=model, prompt=prompt + ('' if (not transparent or use_bg) else '\n\n' + MAGENTA), size=size, n=1, quality='high')
                if transparent and use_bg: kw.update(background='transparent', output_format='png')
                try:
                    t = time.time()
                    if refs:
                        files = [open(p, 'rb') for p in refs]
                        try: r = client.images.edit(image=files, **kw)
                        finally:
                            for f in files: f.close()
                    else:
                        r = client.images.generate(**kw)
                    dst.write_bytes(base64.b64decode(r.data[0].b64_json))
                    model_ok = model
                    log.write(json.dumps({'job': j['id'], 'model': model, 'transparent_param': bool(transparent and use_bg), 'refs': [p.name for p in refs], 'note': a.note, 'sec': round(time.time() - t, 1)}) + '\n'); log.flush()
                    print('ok', j['id'], model, '%.0fs' % (time.time() - t))
                    done = True; break
                except Exception as e:
                    msg = str(e)
                    print('  %s with %s%s failed: %s' % (j['id'], model, ' +transparent' if (transparent and use_bg) else '', msg[:200]))
                    if 'model' in msg.lower() and ('not found' in msg.lower() or 'does not exist' in msg.lower() or 'invalid' in msg.lower()):
                        break          # try the next model
                    if 'billing' in msg.lower() or 'quota' in msg.lower() or 'rate' in msg.lower():
                        time.sleep(30)
            if done: break
        if not done:
            print('GAVE UP', j['id']); log.write(json.dumps({'job': j['id'], 'failed': True}) + '\n'); log.flush()


if __name__ == '__main__':
    sys.exit(main())
