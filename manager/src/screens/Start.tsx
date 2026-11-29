import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { fmtDate } from "../game/dates";
import { deleteSave, downloadSave, importSaveText, listSaves, readSaveRaw, useGame } from "../game/store";

export function Start() {
  const nav = useNavigate();
  const load = useGame((s) => s.load);
  const [saves, setSaves] = useState(listSaves());
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="start">
      <div className="start-card grid g2" style={{ alignItems: "center", gap: 32 }}>
        <div className="col" style={{ gap: 14 }}>
          <div className="row"><div className="brand-mark">VM</div><span className="muted">VM26 Manager · prototipe</span></div>
          <div className="hero">Bangun dinasti VALORANT,<br />satu keputusan sulit setiap minggu.</div>
          <p className="muted" style={{ maxWidth: 440 }}>
            Kelola roster, staf, kontrak, dan strategi di bawah aturan VCT. Pemain berkembang pelan dan dibatasi potensi; sukses selalu ada harganya.
          </p>
          <div className="row">
            <button className="btn primary lg" onClick={() => nav("/new")}>Karier baru</button>
            {saves[0] && <button className="btn lg" onClick={async () => { if (await load(saves[0].id)) nav("/home"); else setErr("Save tidak bisa dibuka."); }}>Lanjutkan</button>}
          </div>
          {err && <div className="note bad">{err}</div>}
        </div>
        <section className="panel">
          <div className="panel-h"><h2>Save game</h2>
            <label className="btn sm" style={{ marginLeft: "auto" }} title="Buka file .vm26.json hasil ekspor">Impor dari file
              <input type="file" accept=".json,application/json" style={{ display: "none" }} onChange={async (e) => {
                const f = e.target.files?.[0]; if (!f) return;
                const r = await importSaveText(await f.text());
                if (r.error) setErr(r.error); else { setErr(null); setSaves(listSaves()); }
                e.target.value = "";
              }} />
            </label>
          </div>
          <div className="panel-b tight">
            {saves.length === 0 && <div className="empty">Belum ada save. Mulai karier baru, atau impor file save.</div>}
            {saves.map((s) => (
              <div key={s.id} className="list-item">
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>{s.team}</div>
                  <div className="muted" style={{ fontSize: 12 }}>{s.manager} · tanggal game {fmtDate(s.date)} · disimpan {new Date(s.updatedAt).toLocaleString("id-ID")}</div>
                </div>
                <button className="btn sm primary" onClick={async () => { if (await load(s.id)) nav("/home"); else setErr("Save tidak bisa dibuka."); }}>Muat</button>
                <button className="btn sm ghost" title="Unduh save sebagai file untuk backup atau pindah perangkat" onClick={async () => { const g = await readSaveRaw(s.id); if (g) downloadSave(g); else setErr("Save tidak bisa dibaca."); }}>Ekspor</button>
                <button className="btn sm ghost danger" onClick={async () => { if (confirmDelete(s.team)) { await deleteSave(s.id); setSaves(listSaves()); } }}>Hapus</button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function confirmDelete(name: string) {
  return window.confirm(`Hapus save ${name}? Ini tidak bisa dibatalkan.`);
}
