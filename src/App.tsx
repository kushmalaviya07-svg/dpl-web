
import React, {lazy, Suspense} from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import { Home } from "./pages/Home";
const Rules = lazy(() => import("./pages/Rules").then(m => ({ default: m.Rules })));
const Matches = lazy(() => import("./pages/Matches").then(m => ({ default: m.Matches })));
const UpcomingMatches=lazy(()=>import("./pages/UpcomingMatches").then(m=>({default:m.UpcomingMatches})));
const LiveMatch=lazy(()=>import("./pages/LiveMatch").then(m=>({default:m.LiveMatch})));
const PointsTable=lazy(()=>import("./pages/PointsTable").then(m=>({default:m.PointsTablePage})));
const SeasonLeaders=lazy(()=>import("./pages/SeasonLeaders").then(m=>({default:m.SeasonLeaders})));
const Sponsors=lazy(()=>import("./pages/Sponsors").then(m=>({default:m.Sponsors})));
const Announcements=lazy(()=>import("./pages/Announcements").then(m=>({default:m.Announcements})));
const NotFound=lazy(()=>import("./pages/NotFound").then(m=>({default:m.NotFound})));
const Finale=lazy(()=>import("./pages/Finale").then(m=>({default:m.Finale})));
const AdminLogin=lazy(()=>import("./pages/AdminLogin").then(m=>({default:m.AdminLogin})));
const AdminDashboard=lazy(()=>import("./pages/AdminDashboard").then(m=>({default:m.AdminDashboard})));
const OBSOverlay=lazy(()=>import("./pages/OBSOverlay").then(m=>({default:m.OBSOverlay})));

const Teams=lazy(()=>import("./pages/Teams").then(m=>({default:m.Teams})));

const Auction=lazy(()=>import("./pages/auction/Auction").then(m=>({default:m.Auction})));

const Archive=lazy(()=>import("./pages/NextEra").then(m=>({default:m.Archive})));
const Fans=lazy(()=>import("./pages/NextEra").then(m=>({default:m.Fans})));
const AuctionHistory028=lazy(()=>import("./pages/Insights028").then(m=>({default:m.AuctionHistory028})));
const Profile028=lazy(()=>import("./pages/Insights028").then(m=>({default:m.Profile028})));
const TournamentHistory=lazy(()=>import("./pages/TournamentHistory").then(m=>({default:m.TournamentHistory})));
const Control028=lazy(()=>import("./pages/Insights028").then(m=>({default:m.Control028})));
function ScrollToTop() {
  const { pathname } = useLocation();
  React.useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);
  React.useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => { window.history.scrollRestoration = previous; };
  }, []);
  return null;
}
const App = () => (
  <Suspense fallback={<div className="ne-loading" role="status">DEVADHIRAJ / LOADING MATCHDAY…</div>}>
  <ScrollToTop />
  <Routes>
    {/* Public site */}
    <Route path="/" element={<Home />} />
    <Route path="/finale" element={<Finale />} />
    <Route path="/legacy" element={<Archive/>}/><Route path="/history" element={<TournamentHistory/>}/><Route path="/fans" element={<Fans/>}/>
    <Route path="/matches" element={<Matches />} />
    <Route path="/rules" element={<Rules />} />
    <Route path="/upcoming" element={<UpcomingMatches />} />
    <Route path="/live/:matchId" element={<LiveMatch />} />
    <Route path="/teams" element={<Teams />} />
    <Route path="/points" element={<PointsTable />} />
    <Route path="/leaders" element={<SeasonLeaders />} />
    <Route path="/sponsors" element={<Sponsors />} />
    <Route path="/announcements" element={<Announcements />} />
    {/* OBS browser-source overlay (public, read-only, transparent) */}
    <Route path="/overlay/obs" element={<OBSOverlay />} />
    <Route path="/auction" element={<Auction />} />
    <Route path="/auction/projector" element={<Auction mode="projector" />} />
    <Route path="/admin/auction" element={<Auction mode="admin" />} />
    {/* Admin */}
    <Route path="/admin/login" element={<AdminLogin />} />
    <Route path="/admin" element={<AdminDashboard />} />
    <Route path="/auction/history" element={<AuctionHistory028/>}/><Route path="/player/:id" element={<Profile028/>}/><Route path="/admin/control" element={<Control028/>}/><Route path="*" element={<NotFound />} />
  </Routes>
  </Suspense>
);

export default App;
