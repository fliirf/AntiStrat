import { Challengers } from "./screens/Challengers";
import { History } from "./screens/History";
import { Rankings } from "./screens/Rankings";
import { Press } from "./screens/Press";
import { Social } from "./screens/Social";
import { Career } from "./screens/Career";
import { Compare } from "./screens/Compare";
import { Agenda } from "./screens/Agenda";
import { Academy } from "./screens/Academy";
import { HashRouter, Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { useGame } from "./game/store";
import { Club } from "./screens/Club";
import { Facilities } from "./screens/Facilities";
import { Competitions } from "./screens/Competitions";
import { DataHub } from "./screens/DataHub";
import { Dynamics } from "./screens/Dynamics";
import { Finances } from "./screens/Finances";
import { Home } from "./screens/Home";
import { Inbox } from "./screens/Inbox";
import { MatchDay } from "./screens/MatchDay";
import { NewGame } from "./screens/NewGame";
import { PlayerProfile } from "./screens/PlayerProfile";
import { Roster } from "./screens/Roster";
import { Schedule } from "./screens/Schedule";
import { Scouting } from "./screens/Scouting";
import { StaffScreen } from "./screens/Staff";
import { Start } from "./screens/Start";
import { Tactics } from "./screens/Tactics";
import { TeamView } from "./screens/TeamView";
import { Training } from "./screens/Training";
import { Transfers } from "./screens/Transfers";

export function App() {
  const has = useGame((s) => !!s.game);
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={has ? <Navigate to="/home" replace /> : <Start />} />
        <Route path="/new" element={<NewGame />} />
        <Route element={<Layout />}>
          <Route path="/home" element={<Home />} />
          <Route path="/agenda" element={<Agenda />} />
          <Route path="/inbox" element={<Inbox />} />
          <Route path="/roster" element={<Roster />} />
          <Route path="/player/:id" element={<PlayerProfile />} />
          <Route path="/team/:id" element={<TeamView />} />
          <Route path="/dynamics" element={<Dynamics />} />
          <Route path="/tactics" element={<Tactics />} />
          <Route path="/training" element={<Training />} />
          <Route path="/training/:tab" element={<Training />} />
          <Route path="/academy" element={<Academy />} />
          <Route path="/staff" element={<StaffScreen />} />
          <Route path="/schedule" element={<Schedule />} />
          <Route path="/competitions" element={<Competitions />} />
          <Route path="/competitions/:id" element={<Competitions />} />
          <Route path="/datahub" element={<DataHub />} />
          <Route path="/challengers" element={<Challengers />} />
          <Route path="/challengers/:tab" element={<Challengers />} />
          <Route path="/history" element={<History />} />
          <Route path="/history/:tab" element={<History />} />
          <Route path="/rankings" element={<Rankings />} />
          <Route path="/press" element={<Press />} />
          <Route path="/social" element={<Social />} />
          <Route path="/career" element={<Career />} />
          <Route path="/scouting" element={<Scouting />} />
          <Route path="/transfers" element={<Transfers />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/finances" element={<Finances />} />
          <Route path="/club" element={<Club />} />
          <Route path="/facilities" element={<Facilities />} />
          <Route path="/match/:id" element={<MatchDay />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
