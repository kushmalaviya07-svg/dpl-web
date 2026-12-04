import React from 'react';
import { Header, Footer } from '../components/Layout';
import { Link } from 'react-router-dom';

export const NotFound = () => (
  <div className="dpl-public elite-page">
    <Header />
    <main className="pt-20 flex-1 flex items-center justify-center px-4">
      <div className="text-center">
        <h1 className="font-display text-6xl font-bold text-ember mb-4">404</h1>
        <p className="text-white/70 text-xl mb-6">Page not found</p>
        <Link to="/" className="px-6 py-3 bg-ember hover:bg-ember/80 text-white rounded-lg font-semibold transition-colors">
          Back to Home
        </Link>
      </div>
    </main>
    <Footer />
  </div>
);
