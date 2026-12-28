"""Rebuild the server-only renderer: python inference/build-paint.py /path/to/OpenBLAS.
OpenBLAS 0.3.29, `make libs TARGET=HASWELL DYNAMIC_ARCH=1 DYNAMIC_LIST='HASWELL SKYLAKEX' NO_SHARED=1 NO_LAPACK=1 NOFORTRAN=1 NUM_THREADS=2 BUILD_SINGLE=1 ONLY_CBLAS=1 USE_THREAD=1 CFLAGS='-fdata-sections -ffunction-sections'`.
No model weights are distributed in the executable.
"""
from pathlib import Path
from urllib.request import urlopen
from xml.etree.ElementTree import fromstring
from hashlib import sha256
import gzip, math, subprocess, sys, tempfile

src = Path(__file__).resolve().parent
blas = Path(sys.argv[1]).resolve()
text = 'Sana-Sprint_0.6B_ov_int4/resolve/9c881bcec98038ab14fd532175e519770fe3053b/'
visual = 'Sana-Sprint-0.6B-ov-int8/resolve/076d0516ca91e7d8fc9d548a883ab1ff6f6d48bf/'

# Generate a fixed, trusted layout from the OpenVINO IR. Network bytes at runtime
# are only tensor values; they cannot specify allocation sizes or executable ops.
def layout(repo, part, digest, count):
    xml = urlopen('https://huggingface.co/circulus/' + repo + part + '/openvino_model.xml', timeout=20).read()
    assert sha256(xml).hexdigest() == digest
    constants = {x.get('name'): x.find('data').attrib for x in fromstring(xml).find('layers') if x.get('type') == 'Const'}
    rows = []
    for name, dt in constants.items():
        kind = dt['element_type']
        offset, size = int(dt['offset']), int(dt['size'])
        if kind in ('u4','u8') and not name.endswith('/zero_point') and 'rotary_emb' not in name:
            zeros = constants[name+'/zero_point']
            scale = constants[name+'/scale']
            assert int(zeros['offset']) == offset + size and int(scale['offset']) == offset + size + int(zeros['size'])
            height = math.prod(map(int, scale['shape'].split(', ')))
            bits = int(kind[1:])
            rows.append((offset,height,size*8//bits//height,bits))
        elif kind == 'f32' and (size >= 100 or 'decoder.conv_out' in name):
            rows.append((offset,1,size//4,32))
    assert len(rows) == count
    return 'constexpr Spec ' + part + '[] = {\n' + ''.join('  {%s,%s,%s,%s},\n'%r for r in rows) + '};\n'

with tempfile.TemporaryDirectory() as tmp:
    directory = Path(tmp)
    tables = layout(text, 'text_encoder', '074f5437f5a73f78c72ed406d0d88b43e1ca333924aa6d4bc585af5cc7e052c2', 288)
    tables += layout(visual, 'transformer', '15d5aeefd4dbf1d2af11cfa772131efecf0393d06e3364c9bfbf32382b0d76d4', 665)
    tables += layout(visual, 'vae_decoder', 'a074f14972fb27fdd5d572857533f5680dca1c6278c9de645bc5ad931a4d1d4a', 196)
    (directory/'layout.h').write_text(tables)
    exe = directory/'sky-paint'
    subprocess.run(['g++','-O3','-ffast-math','-std=c++17','-mavx2','-mf16c','-mfma','-fdata-sections','-ffunction-sections','-static','-s','-I'+tmp,'-I'+str(blas),str(src/'paint.cpp'),str(blas/'libopenblas.a'),'-Wl,--gc-sections','-pthread','-lm','-o',str(exe)],check=True)
    (src/'sky-paint.gz').write_bytes(gzip.compress(exe.read_bytes(),mtime=0))
    (src/'OpenBLAS.LICENSE').write_bytes((blas/'LICENSE').read_bytes())
