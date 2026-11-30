"""Membuat supabase/seed.sql dari sheet bulan tertentu di Excel jadwal.
Pemakaian: python3 -I scripts/make_seed.py <file.xlsx> <nama_sheet> <output.sql>"""
import re, sys, uuid, datetime, json
import openpyxl

xlsx, sheet, out = sys.argv[1:4]
ws = openpyxl.load_workbook(xlsx)[sheet]
BULAN = {'januari':1,'februari':2,'maret':3,'april':4,'mei':5,'juni':6,'juli':7,'agustus':8,
         'september':9,'oktober':10,'november':11,'desember':12}
HEAD = {'slide','stream','audio','camera','camera 2','switcher','monitoring','magang','visual',
        'audio / visual','aud/vis','audio/visual','gsg'}
def norm_pos(s):
    s = s.strip(); utama = s.endswith('*'); s = s.rstrip('*').strip()
    if s.lower() in ('aud/vis','audio/visual'): s = 'Audio / Visual'
    return s, utama
def is_head(row):
    vals = [c for c in row[3:11] if c is not None and str(c).strip()]
    return bool(vals) and all(str(v).strip().rstrip('*').strip().lower() in HEAD for v in vals)
def q(s): return "'" + str(s).replace("'", "''") + "'" if s not in (None,'') else 'null'
def arr(a): return "array[" + ",".join(q(x) for x in a) + "]::text[]" if a else "'{}'::text[]"

rows = list(ws.iter_rows(min_row=1, max_row=96, max_col=12, values_only=True))
hari, cur, sesi_list = [], None, []
i = 0
while i < len(rows):
    r = rows[i]; rn = i + 1
    B, D, L = r[1], r[3], r[11]
    if B and re.search(r'\d+\s+\w+\s+\d{4}', str(B)):
        m = re.search(r'(\d+)\s+(\w+)\s+(\d{4})', str(B))
        d = datetime.date(int(m.group(3)), BULAN[m.group(2).lower()], int(m.group(1)))
        lines = [x.strip() for x in str(B).split('\n') if x.strip()]
        judul = None
        if len(lines) > 2 or (len(lines) == 2 and not re.match(r'^(senin|selasa|rabu|kamis|jumat|sabtu|minggu)', lines[0], re.I)):
            judul = lines[0]
        cur = {'id': str(uuid.uuid4()), 'tanggal': d, 'judul': judul, 'catatan': []}
        hari.append(cur)
    if cur and L and rn >= 4 and str(L).strip():
        cur['catatan'].append(str(L).strip())
    if cur and D is not None and i + 2 < len(rows) and is_head(rows[i+1]):
        if isinstance(D, datetime.time):
            jam = f"{D.hour:02d}.{D.minute:02d}"; nama = 'Ibadah'
        else:
            t = str(D).strip()
            m = re.search(r'(\d{1,2})[.:](\d{2})\s*$', t)
            jam = f"{int(m.group(1)):02d}.{m.group(2)}" if m else None
            nama = (t[:m.start()].strip() if m else t) or 'Ibadah'
        head, names = rows[i+1], rows[i+2]
        pos = []
        for c in range(3, 11):
            if head[c] and str(head[c]).strip():
                p, u = norm_pos(str(head[c]))
                n = str(names[c]).strip() if names[c] else None
                pos.append((p, u, n))
        sesi_list.append({'id': str(uuid.uuid4()), 'hari': cur, 'nama': nama, 'jam': jam, 'pos': pos})
        i += 3; continue
    i += 1

# ---- petugas
BID = {'visual':'Visual','slide':'Visual','audio':'Audio','monitoring':'Monitoring','camera':'Camera',
       'camera 2':'Camera','audio / visual':'Audio'}
derived = {}
for s in sesi_list:
    for p, u, n in s['pos']:
        if n:
            derived.setdefault(n, set())
            if p.lower() in BID: derived[n].add(BID[p.lower()])
            if p.lower() == 'audio / visual': derived[n].add('Visual')
# daftar dari leaderboard (kolom O,R,U,X baris 10-22) sebagai tebakan awal bidang
groups = {15:'Visual', 18:'Audio', 21:'Monitoring', 24:'Magang'}
lb = {}
for col, g in groups.items():
    for r in range(10, 26):
        v = ws.cell(r, col).value
        if v and isinstance(v, str) and r < 25: lb.setdefault(v.strip(), g)
CATATAN = {}
for r in range(35, 43):
    v = ws.cell(r, 15).value
    if v and ':' in str(v):
        nm, txt = str(v).split(':', 1); CATATAN[re.sub(r'^\d+\.\s*', '', nm).strip()] = txt.strip()
allnames = sorted(set(derived) | set(lb), key=str.lower)
pid = {n: str(uuid.uuid4()) for n in allnames}

sql = ["-- Seed data awal (dibuat dari Excel). Jalankan SETELAH schema.sql", "begin;"]
POSISI = [('Slide',['Visual']),('Stream',[]),('Visual',['Visual']),('Audio',['Audio']),
          ('Audio / Visual',['Audio','Visual']),('Monitoring',['Monitoring']),('Camera',['Camera']),
          ('Camera 2',['Camera']),('Switcher',[]),('Magang',[]),('GSG',[])]
for k, (n, b) in enumerate(POSISI):
    sql.append(f"insert into posisi(nama,bidang,urutan) values ({q(n)},{arr(b)},{k}) on conflict (nama) do nothing;")
TPL = [('IM','06.00',[('Visual',0),('Audio',1),('Monitoring',0)]),
       ('KOREM','08.00',[('Audio',0)]), ('KOMPA','16.00',[('Audio',0)]),
       ('Katekisasi','08.00',[('Audio / Visual',0)]), ('URPEN','12.00',[('Audio / Visual',0)]),
       ('LS','10.00',[('Slide',0),('Stream',0),('Audio',0),('Camera',0),('Switcher',1),('Monitoring',0),('Magang',0)]),
       ('Natal / Event Khusus','10.00',[('Slide',0),('Audio',0),('Monitoring',1)])]
for n, j, ps in TPL:
    js = json.dumps([{'posisi':p,'utama':bool(u)} for p,u in ps])
    sql.append(f"insert into template_sesi(nama,jam,posisi) values ({q(n)},{q(j)},{q(js)}::jsonb) on conflict (nama) do nothing;")
for n in allnames:
    b = sorted(derived.get(n, set())) or ([lb[n]] if n in lb else [])
    if lb.get(n) == 'Magang' and 'Magang' not in b: b = b + ['Magang']
    sql.append(f"insert into petugas(id,nama,bidang,catatan) values ('{pid[n]}',{q(n)},{arr(b)},{q(CATATAN.get(n))}) on conflict (nama) do nothing;")
for h in hari:
    cat = '\n'.join(h['catatan']) or None
    sql.append(f"insert into hari(id,tanggal,judul,catatan) values ('{h['id']}','{h['tanggal']}',{q(h['judul'])},{q(cat)}) on conflict (tanggal) do nothing;")
ord_in_day = {}
for s in sesi_list:
    hid = s['hari']['id']; o = ord_in_day.get(hid, 0); ord_in_day[hid] = o + 1
    sql.append(f"insert into sesi(id,hari_id,nama,jam,urutan) select '{s['id']}',id,{q(s['nama'])},{q(s['jam'])},{o} from hari where tanggal='{s['hari']['tanggal']}';")
    for k, (p, u, n) in enumerate(s['pos']):
        pv = f"(select id from petugas where nama={q(n)})" if n else 'null'
        sql.append(f"insert into penugasan(sesi_id,posisi,utama,petugas_id,urutan) values ('{s['id']}',{q(p)},{str(u).lower()},{pv},{k});")
sql.append("commit;")
open(out, 'w').write('\n'.join(sql) + '\n')
print(len(hari), 'hari,', len(sesi_list), 'sesi,', len(allnames), 'petugas')
for h in hari: print(h['tanggal'], h['judul'], '|', (' / '.join(h['catatan']))[:50].replace('\n',' '))
