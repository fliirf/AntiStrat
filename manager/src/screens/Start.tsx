import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { clubVars } from "../components/clubColor";
import { Logo, LogoMark } from "../components/Logo";
import { fmtDate } from "../game/dates";
import { deleteSave, downloadSave, importSaveText, listSaves, readSaveRaw, useGame } from "../game/store";

const HOUSE = clubVars({ colors: ["#c8371f", "#ffffff"] });

export function Start() {
  const nav = useNavigate();
  const load = useGame((s) => s.load);
  const [saves, setSaves] = useState(listSaves());
  const [err, setErr] = useState<string | null>(null);
  const open = async (id: string) => { if (await load(id)) nav("/home"); else setErr("Save tidak bisa dibuka."); };
  return (
    <div className="start" style={HOUSE}>
      <div className="start-card col" style={{ gap: 14 }}>
        <div className="poster solo">
          <LogoMark className="ghost-mark" height="118%" />
          <div className="poster-side" style={{ minHeight: "min(52vh, 440px)" }}>
            <Logo height={56} />
            <h2 style={{ fontSize: "clamp(46px, 8.4cqw, 90px)", maxWidth: "7.5em" }}>Pimpin tim VALORANT dari Opens sampai Champions</h2>
            <div>Kelola roster, staf, kontrak, dan strategi di bawah aturan VCT 2027. Pemain berkembang pelan dan dibatasi potensi.</div>
            <div className="row wrap">
              {saves[0] && <button className="btn primary lg" onClick={() => open(saves[0].id)}>Lanjutkan {saves[0].team}</button>}
              <button className={`btn lg ${saves[0] ? "" : "primary"}`} onClick={() => nav("/new")}>Karier baru</button>
            </div>
          </div>
        </div>
        {err && <div className="note bad">{err}</div>}
        <section className="panel">
          <div className="panel-h"><h2>Save</h2>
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
                  <div className="muted" style={{ fontSize: 14 }}>{s.manager} · tanggal game {fmtDate(s.date)} · disimpan {new Date(s.updatedAt).toLocaleString("id-ID")}</div>
                </div>
                <button className="btn sm" onClick={() => open(s.id)}>Muat</button>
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
