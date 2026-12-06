import { AuctionHistory028, Profile028, Control028 } from "./pages/Insights028";
import React from "react";
import { Routes, Route } from "react-router-dom";
import { Home } from "./pages/Home";
import { Matches } from "./pages/Matches";
import { UpcomingMatches } from "./pages/UpcomingMatches";
import { LiveMatch } from "./pages/LiveMatch";
import { PointsTablePage as PointsTable } from "./pages/PointsTable";
import { SeasonLeaders } from "./pages/SeasonLeaders";
import { Sponsors } from "./pages/Sponsors";
import { Announcements } from "./pages/Announcements";
import { NotFound } from "./pages/NotFound";
import { AdminLogin } from "./pages/AdminLogin";
import { AdminDashboard } from "./pages/AdminDashboard";
import { OBSOverlay } from "./pages/OBSOverlay";

import { Teams } from "./pages/Teams";

import { Auction } from "./pages/auction/Auction";

const App = () => (
  <Routes>
    {/* Public site */}
    <Route path="/" element={<Home />} />
    <Route path="/matches" element={<Matches />} />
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
);

export default App;
