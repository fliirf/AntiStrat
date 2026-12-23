// The club's facilities as a floor plan: click a room or a piece of equipment to see what it does,
// what the next level brings and what it costs. Empty rooms ask what to put in them.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { fmtDate } from "../game/dates";
import { money } from "../game/format";
import {
  advice, arenaNet, buildBlock, clubPays, effectText, EQUIP, grantOf, GRANT_SHARE, hasGm, infraOf, infraUpkeep, isAcademyItem, ITEMS, levelOf, MAX_PROJECTS, PROGRAMS, rating, ROOMS, roomSlots, roomsUsed,
  setAuto, setProgram, type ArenaProgram, type InfraKey,
} from "../game/infra";
import { useG, useGame } from "../game/store";
import { condTone, ItemDetail, LevelDots, ProjectRow } from "../components/Facility";
import { PageHead, Panel, Stat } from "../components/ui";

type Pick = InfraKey | "kosong";

export function Facilities() {
  const g = useG();
  const act = useGame((s) => s.act);
  const nav = useNavigate();
  const t = g.teams[g.userTeamId], x = infraOf(t);
  const tips = g.unemployed ? [] : advice(g);
  const [sel, setSel] = useState<Pick>(x.issues[0]?.key ?? x.request?.key ?? tips[0]?.key ?? "gedung");
  if (g.unemployed) return <><PageHead title="Fasilitas" /><div className="empty">Kamu sedang tidak memegang klub.</div></>;
  const built = ROOMS.filter((k) => x.rooms[k] || x.projects.some((p) => p.key === k));
  const empty = Math.max(0, roomSlots(x) - roomsUsed(x));
  const grant = grantOf(g), who = x.request && g.players[x.request.playerId];
  const busy = (k: InfraKey) => x.projects.some((p) => p.key === k);
  const show = (k: Pick) => {
    setSel(k);
    // on a narrow screen the detail sits below the plan
    if (window.innerWidth <= 1100) requestAnimationFrame(() => document.getElementById("fac-detail")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const cls = (k: Pick, extra = "") => `fp-room ${extra} ${sel === k ? "on" : ""}`;
  return (
    <>
      <PageHead title="Fasilitas" sub="Klik ruangan atau peralatan di denah untuk melihat gunanya dan meningkatkannya." />
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Stat k="Nilai fasilitas" v={`${rating(x)}/5`} d={ITEMS.gedung.levels[x.building - 1].name} />
        <Stat k="Biaya per bulan" v={money(infraUpkeep(t))} d="Sewa, perawatan dan staf rumah" />
        <Stat k="Proyek berjalan" v={`${x.projects.length}/${MAX_PROJECTS}`} d={x.projects.length ? `Terdekat ${fmtDate([...x.projects].sort((a, b) => a.end.localeCompare(b.end))[0].end)}` : "Kontraktor sedang kosong"} />
        <Stat k="Saldo klub" v={money(t.balance)} />
      </div>
      {grant && <div className="note good" style={{ marginBottom: 14 }}>Owner menanggung {GRANT_SHARE * 100}% proyek berikutnya, paling banyak {money(grant.cap)}, sampai {fmtDate(grant.until)}. Pakai untuk proyek yang paling mahal.</div>}
      {x.request && who && !busy(x.request.key) && <div className="note row wrap" style={{ marginBottom: 14 }}>
        <span className="grow"><b>{who.handle}</b> minta {ITEMS[x.request.key].name.toLowerCase()} yang lebih baik sebelum {fmtDate(x.request.until)}. Dipenuhi: morale naik. Diabaikan: ia kecewa.</span>
        <button className="btn sm" onClick={() => show(x.request!.key)}>Lihat</button></div>}
      <div className="grid g-side">
        <div className="col" style={{ gap: 14, minWidth: 0 }}>
          <div className="fp">
            <button className={cls("gedung", "fp-head")} aria-pressed={sel === "gedung"} onClick={() => show("gedung")}>
              <b>{ITEMS.gedung.levels[x.building - 1].name}</b><span>{roomsUsed(x)} dari {roomSlots(x)} ruangan terpakai{busy("gedung") ? " · sedang pindah" : ""}</span>
            </button>
            <div className="fp-team">
              <div className="fp-name"><b>Ruang tim</b><span>Peralatan yang dipakai latihan tiap hari</span></div>
              {EQUIP.map((k) => {
                const issue = x.issues.some((i) => i.key === k);
                return (
                  <button key={k} className={cls(k, "fp-eq")} aria-pressed={sel === k} onClick={() => show(k)}>
                    <b>{ITEMS[k].name}</b><LevelDots n={x.equip[k]} of={5} />
                    <span>{ITEMS[k].levels[x.equip[k] - 1].name}</span>
                    <span className={issue ? "bad" : busy(k) ? "info" : condTone(x.cond[k])}>{issue ? "Rusak" : busy(k) ? "Sedang diganti" : `Kondisi ${Math.round(x.cond[k])}%`}</span>
                  </button>
                );
              })}
            </div>
            {built.map((k) => (
              <button key={k} className={cls(k)} aria-pressed={sel === k} onClick={() => show(k)}>
                <b>{ITEMS[k].name}</b><LevelDots n={x.rooms[k] ?? 0} of={3} />
                <span>{x.rooms[k] ? ITEMS[k].levels[x.rooms[k]! - 1].name : "Sedang dibangun"}</span>
                {busy(k) && x.rooms[k] ? <span className="info">Sedang direnovasi</span> : null}
              </button>
            ))}
            {Array.from({ length: empty }, (_, i) => (
              <button key={i} className={cls("kosong", "fp-empty")} aria-pressed={sel === "kosong"} onClick={() => show("kosong")}><b>Ruang kosong</b><span>Pilih isinya</span></button>
            ))}
          </div>
          <button className={cls("arena", "fp-arena")} aria-pressed={sel === "arena"} onClick={() => show("arena")}>
            <b>Arena klub</b><LevelDots n={x.arena} of={4} />
            <span>{x.arena ? ITEMS.arena.levels[x.arena - 1].name : "Belum punya tempat untuk fans"}{busy("arena") ? " · sedang dibangun" : ""}</span>
          </button>
          <Panel title="Saran staf" tight>
            {tips.map((a) => (
              <button key={a.key} className="list-item fac-tip" onClick={() => show(a.key)}>
                <span className="grow"><b>{ITEMS[a.key].name}: {ITEMS[a.key].levels[levelOf(g, a.key)].name}</b><br /><span className="muted">{a.why}</span> <span className="faint">{a.by}</span></span>
                <span className="mono">{money(clubPays(g, a.key, levelOf(g, a.key) + 1))}</span>
              </button>
            ))}
            {!tips.length && <div className="empty">{x.projects.length >= MAX_PROJECTS ? "Dua proyek sedang jalan. Tunggu salah satu selesai." : "Tidak ada yang mendesak untuk saldo sekarang."}</div>}
          </Panel>
        </div>
        <div className="col" id="fac-detail" style={{ gap: 14, minWidth: 0 }}>
          {sel === "kosong" ? (
            <Panel title="Isi ruang kosong" tight>
              {ROOMS.filter((k) => !built.includes(k)).map((k) => (
                <button key={k} className="list-item fac-tip" onClick={() => show(k)}>
                  <span className="grow"><b>{ITEMS[k].name}</b><br /><span className="muted">{ITEMS[k].what}</span><br /><span className="faint">{effectText(g, k, 1)}</span></span>
                  <span className={`mono ${buildBlock(g, k) ? "faint" : ""}`}>{money(clubPays(g, k, 1))}</span>
                </button>
              ))}
            </Panel>
          ) : <ItemDetail k={sel} />}
          {sel === "arena" && x.arena > 0 && (
            <Panel title="Acara di arena">
              <div className="col" style={{ gap: 10 }}>
                {(Object.keys(PROGRAMS) as ArenaProgram[]).map((k) => (
                  <label key={k} className="row" style={{ alignItems: "flex-start" }}>
                    <input type="radio" name="program" checked={(x.program ?? "nobar") === k} onChange={() => act((d) => setProgram(d, k), { save: true })} style={{ marginTop: 4 }} />
                    <span className="grow"><b>{PROGRAMS[k].label}</b><br /><span className="muted">{PROGRAMS[k].help}</span></span>
                    <span className={`mono ${arenaNet(g, t, x.arena, k) >= 0 ? "good" : "bad"}`}>{money(arenaNet(g, t, x.arena, k))}/bln</span>
                  </label>
                ))}
                {x.lastArena !== undefined && <div className="faint">Bulan lalu {money(x.lastArena)}.</div>}
              </div>
            </Panel>
          )}
          {x.projects.length > 0 && <Panel title="Proyek berjalan"><div className="col" style={{ gap: 16 }}>{x.projects.map((p) => (
            <div key={p.key}>{isAcademyItem(p.key) && <button className="btn ghost sm" onClick={() => nav("/academy")}>Akademi</button>}<ProjectRow k={p.key} /></div>))}</div></Panel>}
          <Panel title="Perawatan">
            <label className="row" style={{ alignItems: "flex-start" }}>
              <input type="checkbox" checked={!!x.auto} disabled={!hasGm(g)} onChange={(e) => act((d) => setAuto(d, e.target.checked), { save: true })} style={{ marginTop: 4 }} />
              <span><b>Serahkan perbaikan ke GM</b><br /><span className="muted">{hasGm(g) ? "GM langsung memperbaiki yang rusak dan mengganti peralatan yang kondisinya di bawah 50%. Upgrade tetap keputusanmu." : "Klub belum punya GM. Rekrut di halaman Staf."}</span></span>
            </label>
          </Panel>
        </div>
      </div>
    </>
  );
}
