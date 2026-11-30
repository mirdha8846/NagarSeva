import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import apiClient from '../../api/apiClient';
import { CATEGORIES } from '../../constants/categories';
import { MapContainer, TileLayer, Marker, Popup, useMap, CircleMarker } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './DashboardPage.css';

// Fix for default Leaflet marker icons in React
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

const PAGE_SIZE = 50;

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  iconRetinaUrl: markerIcon2x,
  shadowUrl: markerShadow,
});

const MapUpdater = ({ center }) => {
  const map = useMap();
  useEffect(() => {
    if (center) map.flyTo(center, 14, { animate: true });
  }, [center, map]);
  return null;
};

const StatCard = ({ icon, color, bgColor, label, value, trend, trendColor, trendBg }) => (
  <div className="stat-card">
    <div className="stat-header">
      <div className="stat-icon-bg" style={{ backgroundColor: bgColor, color: color }}>
        <span className="material-symbols-outlined">{icon}</span>
      </div>
      {trend && (
        <span className="trend-badge" style={{ backgroundColor: trendBg, color: trendColor }}>
          <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>trending_up</span> {trend}
        </span>
      )}
    </div>
    <div className="stat-label">{label}</div>
    <div className="stat-value">{value}</div>
  </div>
);

const ProgressBarCard = ({ icon, color, bgColor, label, value, percentage }) => (
  <div className="stat-card">
    <div className="stat-header">
      <div className="stat-icon-bg" style={{ backgroundColor: bgColor, color: color }}>
        <span className="material-symbols-outlined">{icon}</span>
      </div>
    </div>
    <div className="stat-label" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
      <span>{label}</span>
      <span>{percentage}%</span>
    </div>
    <div className="progress-container">
      <div className="progress-fill" style={{ backgroundColor: color, width: `${percentage}%` }}></div>
    </div>
    <div className="stat-value">{value}</div>
  </div>
);

const getMarkerIcon = (status) => {
  let color = '#EF4444'; // default red for open
  let className = 'custom-status-icon';
  
  if (status === 'resolved') color = '#10B981'; // green
  if (status === 'in_progress') {
    color = '#F59E0B'; // orange
    className += ' status-pulse-orange';
  }
  if (status === 'open') {
    className += ' status-pulse-red';
  }
  
  return L.divIcon({
    className: className,
    html: `<div style="background-color: ${color}; width: 18px; height: 18px; border-radius: 50%; border: 3px solid white; box-shadow: 0 0 8px rgba(0,0,0,0.3);"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9]
  });
};

const DashboardPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [analytics, setAnalytics] = useState(null);
  const [recentIssues, setRecentIssues] = useState([]);
  const [allIssues, setAllIssues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [userLocation, setUserLocation] = useState(null);
  const [locationFetched, setLocationFetched] = useState(false);
  const [mapFilter, setMapFilter] = useState({ category: 'All', status: 'All' });
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setUserLocation([position.coords.latitude, position.coords.longitude]);
          setLocationFetched(true);
        },
        (error) => {
          console.log('Location disabled or error', error);
          setUserLocation(null); // No geo filter — show all issues
          setLocationFetched(true);
        }
      );
    } else {
      setUserLocation(null); // No geo filter — show all issues
      setLocationFetched(true);
    }
  }, []);

  useEffect(() => {
    if (!locationFetched) return;

    const fetchData = async () => {
      try {
        setLoading(true);
        // Only add geo params if we have a real GPS location
        const queryParams = userLocation
          ? `lat=${userLocation[0]}&lng=${userLocation[1]}&dist=50000`
          : ''; // no geo filter when GPS is unavailable

        const [analyticsRes, issuesRes] = await Promise.all([
          apiClient.get(`/analytics${queryParams ? '?' + queryParams : ''}`),
          apiClient.get(`/issues?page=${page}&pageSize=${PAGE_SIZE}${queryParams ? '&' + queryParams : ''}`)
        ]);
        setAnalytics(analyticsRes.data);
        const fetchedIssues = issuesRes.data.issues || issuesRes.data;
        setAllIssues(fetchedIssues);
        setRecentIssues(fetchedIssues.slice(0, 5));
        setTotal(issuesRes.data.total ?? fetchedIssues.length);
      } catch (error) {
        console.error('Error fetching dashboard data:', error);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [locationFetched, userLocation, page]);

  if (loading) {
    return <div className="loading-container" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}>Loading Dashboard...</div>;
  }

  const { summary, categoryStats, statusStats } = analytics || {};
  const inProgressCount = statusStats?.find(s => s._id === 'in_progress')?.count || 0;

  return (
    <>
      {/* Greeting Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h2 className="register-title" style={{ fontSize: '28px' }}>Good morning, {user?.name?.split(' ')[0] || 'Citizen'} 👋</h2>
          <p className="register-subtitle">Local Feed • {locationFetched ? 'Based on live location' : 'Locating...'} • Last updated just now</p>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button className="login-button" style={{ backgroundColor: 'white', color: 'var(--on-surface-variant)', border: '1px solid var(--outline)', width: 'auto', padding: '0 16px', height: '40px', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>download</span>
            Download Report
          </button>
          <button className="login-button" style={{ width: 'auto', padding: '0 16px', height: '40px', fontSize: '14px', display: 'flex', alignItems: 'center', gap: '8px' }} onClick={() => navigate('/report-issue')}>
            <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>add</span>
            Report Issue
          </button>
        </div>
      </div>

      {/* KPI Stats */}
      <div className="stats-grid">
        <StatCard 
          icon="report" 
          color="#2563EB" 
          bgColor="#EFF6FF" 
          label="Total Issues" 
          value={summary?.totalIssues?.toLocaleString() || '0'} 
          trend="12%" 
          trendColor="#059669" 
          trendBg="#ECFDF5" 
        />
        <ProgressBarCard 
          icon="check_circle" 
          color="#059669" 
          bgColor="#ECFDF5" 
          label="Resolved" 
          value={summary?.resolvedIssues?.toLocaleString() || '0'} 
          percentage={Math.round(summary?.resolutionRate || 0)} 
        />
        <div className="stat-card">
          <div className="stat-header">
            <div className="stat-icon-bg" style={{ backgroundColor: '#FFFBEB', color: '#D97706' }}>
              <span className="material-symbols-outlined">pending_actions</span>
            </div>
          </div>
          <div className="stat-label">In Progress</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <div className="stat-value">{inProgressCount}</div>
            <div style={{ fontSize: '12px', color: 'var(--on-surface-variant)' }}>Avg: 3.2 days</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-header">
            <div className="stat-icon-bg" style={{ backgroundColor: '#F5F3FF', color: '#7C3AED' }}>
              <span className="material-symbols-outlined">workspace_premium</span>
            </div>
            <span style={{ fontSize: '10px', fontWeight: 600, color: '#7C3AED', backgroundColor: '#F5F3FF', padding: '4px 8px', borderRadius: '4px', border: '1px solid #EDE9FE' }}>
              {user?.role === 'authority' ? 'Authority official' : 'Silver Contributor'}
            </span>
          </div>
          <div className="stat-label">Civic Points</div>
          <div className="stat-value">{user?.points || 0} <span style={{ fontSize: '14px', fontWeight: 400, color: 'var(--on-surface-variant)' }}>pts</span></div>
        </div>
      </div>

      {/* Map and Recent Feed */}
      <div className="split-grid">
        <div className="card-frame">
          <div className="card-header">
            <h3 className="card-title">Local Issue Map</h3>
            <div style={{ display: 'flex', gap: '8px' }}>
              {['All', ...CATEGORIES].map(cat => (
                <button 
                  key={cat}
                  className="send-otp-btn" 
                  style={{ 
                    padding: '4px 12px', 
                    border: '1px solid var(--outline)', 
                    backgroundColor: mapFilter.category === cat ? 'var(--primary)' : 'var(--surface-container)',
                    color: mapFilter.category === cat ? 'white' : 'var(--on-surface)'
                  }}
                  onClick={() => setMapFilter(prev => ({ ...prev, category: cat }))}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
          <div className="map-placeholder" style={{ padding: 0, overflow: 'hidden', position: 'relative' }}>
            <MapContainer center={userLocation || [20.5937, 78.9629]} zoom={userLocation ? 13 : 5} style={{ height: '100%', width: '100%', zIndex: 1 }}>
              <TileLayer
                url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
                attribution='&copy; <a href="https://carto.com/">CARTO</a>'
              />
              <MapUpdater center={userLocation} />
              
              {/* User Location Indicator - only show if GPS available */}
              {userLocation && (
                <CircleMarker 
                  center={userLocation} 
                  radius={7} 
                  fillColor="#3b82f6" 
                  color="white" 
                  weight={2} 
                  fillOpacity={1} 
                >
                  <Popup><strong>You are here</strong></Popup>
                </CircleMarker>
              )}

              {allIssues
                .filter(i => {
                  const hasCoords = i.location?.coordinates;
                  const matchesCat = mapFilter.category === 'All' || i.category === mapFilter.category;
                  const matchesStatus = mapFilter.status === 'All' || i.status === mapFilter.status;
                  return hasCoords && matchesCat && matchesStatus;
                })
                .map((issue, idx) => {
                  // Add a tiny jitter to markers at the exact same location to make them all visible
                  const jitter = 0.0001; 
                  const lat = issue.location.coordinates[1] + (Math.random() - 0.5) * jitter;
                  const lng = issue.location.coordinates[0] + (Math.random() - 0.5) * jitter;
                  
                  return (
                    <Marker 
                      key={issue._id} 
                      position={[lat, lng]}
                      icon={getMarkerIcon(issue.status)}
                    >
                      <Popup>
                        <div style={{ padding: '4px' }}>
                          <strong style={{ display: 'block', marginBottom: '4px' }}>{issue.title}</strong>
                          <div style={{ display: 'flex', gap: '6px', marginBottom: '8px' }}>
                            <span className={`status-pill ${issue.status}`} style={{ fontSize: '10px', padding: '2px 8px' }}>{issue.status}</span>
                            <span style={{ fontSize: '10px', color: 'var(--on-surface-variant)' }}>{issue.category}</span>
                          </div>
                          <button 
                            className="login-button" 
                            style={{ height: '28px', fontSize: '11px', width: '100%' }}
                            onClick={() => navigate('/community-feed')}
                          >
                            View Details
                          </button>
                        </div>
                      </Popup>
                    </Marker>
                  );
                })}
            </MapContainer>
            
            <div style={{ position: 'absolute', bottom: '16px', left: '16px', zIndex: 1000, backgroundColor: 'rgba(255,255,255,0.9)', padding: '12px', borderRadius: '8px', border: '1px solid var(--outline-variant)', fontSize: '12px', pointerEvents: 'none' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: 'var(--error)' }}></div> Open (Critical)</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#D97706' }}></div> In Progress</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}><div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#059669' }}></div> Resolved</div>
              </div>
            </div>
          </div>
        </div>

        <div className="card-frame">
          <div className="card-header">
            <h3 className="card-title">Recent Issues</h3>
            <button style={{ background: 'none', border: 'none', color: 'var(--primary)', fontWeight: 500, fontSize: '14px', cursor: 'pointer' }}>View All</button>
          </div>
          <div className="issue-list">
            {recentIssues.length > 0 ? recentIssues.map(issue => (
              <div className="issue-item" key={issue._id}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ fontSize: '12px', color: 'var(--on-surface-variant)', fontFamily: 'var(--font-mono)' }}>#{issue._id.slice(-6).toUpperCase()}</span>
                  <span className={`status-chip ${issue.status}`} style={{ 
                    backgroundColor: issue.status === 'resolved' ? '#ECFDF5' : issue.status === 'in_progress' ? '#FFFBEB' : 'var(--error-container)', 
                    color: issue.status === 'resolved' ? '#059669' : issue.status === 'in_progress' ? '#D97706' : 'var(--on-error-container)',
                    border: '1px solid rgba(0,0,0,0.1)'
                  }}>{issue.status}</span>
                </div>
                <h4 style={{ fontSize: '16px', fontWeight: 500, margin: '0 0 4px 0' }}>{issue.title}</h4>
                
                {/* Progress Bar for Issue */}
                <div style={{ marginBottom: '12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', marginBottom: '4px', color: 'var(--on-surface-variant)' }}>
                    <span>Resolution Progress</span>
                    <span>{issue.progress || 0}%</span>
                  </div>
                  <div className="progress-container" style={{ height: '6px', backgroundColor: 'var(--outline-variant)' }}>
                    <div 
                      className="progress-fill" 
                      style={{ 
                        height: '6px', 
                        width: `${issue.progress || 0}%`, 
                        backgroundColor: issue.status === 'resolved' ? '#059669' : issue.status === 'in_progress' ? '#D97706' : 'var(--primary)'
                      }}
                    ></div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '16px', fontSize: '12px', color: 'var(--on-surface-variant)' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><span className="material-symbols-outlined" style={{ fontSize: '16px' }}>location_on</span> {issue.location?.address || 'N/A'}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><span className="material-symbols-outlined" style={{ fontSize: '16px' }}>schedule</span> {new Date(issue.createdAt).toLocaleDateString()}</span>
                </div>
              </div>
            )) : <p>No recent issues</p>}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px' }}>
            <span style={{ fontSize: '12px', color: 'var(--on-surface-variant)' }}>
              Page {page} of {Math.max(Math.ceil(total / PAGE_SIZE), 1)}
            </span>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                className="login-button"
                style={{ width: 'auto', padding: '0 16px', height: '32px', fontSize: '13px' }}
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <button
                className="login-button"
                style={{ width: 'auto', padding: '0 16px', height: '32px', fontSize: '13px' }}
                disabled={page * PAGE_SIZE >= total}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Section */}
      <div className="bottom-grid">
        <div className="card-frame" style={{ padding: '24px' }}>
          <h3 className="card-title" style={{ marginBottom: '24px' }}>Category Breakdown</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {categoryStats && categoryStats.length > 0 ? categoryStats.map((cat, idx) => {
              const colors = ['var(--primary)', '#D97706', 'var(--secondary)', 'var(--outline)'];
              const percentage = summary?.totalIssues > 0 ? Math.round((cat.count / summary.totalIssues) * 100) : 0;
              return (
                <div key={cat._id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '14px', marginBottom: '4px' }}>
                    <span style={{ fontWeight: 500 }}>{cat._id}</span>
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--on-surface-variant)' }}>{percentage}%</span>
                  </div>
                  <div className="progress-container" style={{ height: '8px' }}>
                    <div className="progress-fill" style={{ backgroundColor: colors[idx % colors.length], width: `${percentage}%`, height: '8px' }}></div>
                  </div>
                </div>
              );
            }) : <p>No category data</p>}
          </div>
        </div>

        <div className="card-frame" style={{ padding: '24px' }}>
          <h3 className="card-title" style={{ marginBottom: '24px' }}>Quick Actions</h3>
          <div className="quick-actions-grid">
            <button className="action-btn" onClick={() => navigate('/report-issue')}>
              <div className="action-icon" style={{ backgroundColor: 'rgba(33,81,218,0.1)', color: 'var(--primary)' }}>
                <span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>add_circle</span>
              </div>
              <span style={{ fontSize: '14px', fontWeight: 500 }}>Report Issue</span>
            </button>
            <button className="action-btn">
              <div className="action-icon" style={{ backgroundColor: 'var(--surface-container-high)', color: 'var(--on-surface-variant)' }}>
                <span className="material-symbols-outlined">map</span>
              </div>
              <span style={{ fontSize: '14px', fontWeight: 500 }}>View Map</span>
            </button>
            <button className="action-btn">
              <div className="action-icon" style={{ backgroundColor: 'var(--surface-container-high)', color: 'var(--on-surface-variant)' }}>
                <span className="material-symbols-outlined">forum</span>
              </div>
              <span style={{ fontSize: '14px', fontWeight: 500 }}>Community</span>
            </button>
            <button className="action-btn">
              <div className="action-icon" style={{ backgroundColor: 'var(--surface-container-high)', color: 'var(--on-surface-variant)' }}>
                <span className="material-symbols-outlined">bar_chart</span>
              </div>
              <span style={{ fontSize: '14px', fontWeight: 500 }}>Analytics</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
};

export default DashboardPage;
