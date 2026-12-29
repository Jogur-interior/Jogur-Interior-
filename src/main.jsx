import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#141414', color: '#fff', padding: 20 }}>
          <div style={{ maxWidth: 480, textAlign: 'center' }}>
            <h1 style={{ color: '#e8c877' }}>Jogur Interior</h1>
            <p>Something went wrong while loading the app.</p>
            <p style={{ color: '#bbb' }}>{String(this.state.error?.message || this.state.error)}</p>
            <button onClick={() => window.location.reload()}
              style={{ padding: '13px 28px', borderRadius: 99, border: 'none', background: '#e91e63', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>
              Refresh app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode><ErrorBoundary><App /></ErrorBoundary></React.StrictMode>
);
