import React from 'react';
import { Header, Footer } from '../components/Layout';

export const Announcements = () => (
  <div className="dpl-public elite-page">
    <Header />
    <main className="pt-20 max-w-7xl mx-auto px-4 pb-12">
      <h1 className="font-display text-3xl font-bold text-white mb-6">Announcements</h1>
      <div className="bg-graphite/50 border border-white/10 rounded-xl p-6 text-center">
        <p className="text-white/70">Announcements will appear here</p>
      </div>
    </main>
    <Footer />
  </div>
);
