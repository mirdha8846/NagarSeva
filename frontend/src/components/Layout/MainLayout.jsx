import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate, Link } from 'react-router-dom';
import Sidebar from '../Sidebar/Sidebar';
import apiClient from '../../api/apiClient';
import { useAuth } from '../../context/AuthContext';
import './MainLayout.css';

const MainLayout = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }

    const fetchNotifications = async () => {
      try {
        const { data } = await apiClient.get('/notifications');
        setNotifications(data.notifications || []);
        setUnreadCount(data.unreadCount || 0);
      } catch (error) {
        console.error('Error fetching notifications:', error);
      }
    };

    fetchNotifications();
  }, [user]);

  const handleMarkAllRead = async () => {
    const unread = notifications.filter(n => !n.read);
    try {
      await Promise.all(unread.map(n => apiClient.patch(`/notifications/${n._id}`)));
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch (error) {
      console.error('Error marking notifications as read:', error);
    }
  };

  return (
    <div className="dashboard-container">
      <Sidebar />

      {/* Main Content Area */}
      <div className="dashboard-main">
        {/* TopNavBar */}
        <header className="dash-header">
          <div className="header-left">
            <button className="mobile-trigger">
              <span className="material-symbols-outlined">menu</span>
            </button>
            <div className="header-meta">
              <span style={{ fontWeight: 500 }}>Ward 42, Pune</span>
              <span style={{ color: '#94a3b8' }}>•</span>
              <span style={{ fontWeight: 500, cursor: 'pointer' }}>English | हिंदी</span>
            </div>
          </div>
          <div className="header-right" style={{ position: 'relative' }}>
            <button
              className="help-button"
              style={{ padding: '8px', position: 'relative' }}
              onClick={() => setShowNotifications(prev => !prev)}
            >
              <span className="material-symbols-outlined" style={{ color: '#475569' }}>notifications</span>
              {unreadCount > 0 && (
                <span style={{
                  position: 'absolute',
                  top: '2px',
                  right: '2px',
                  minWidth: '16px',
                  height: '16px',
                  borderRadius: '8px',
                  backgroundColor: '#ba1a1a',
                  color: 'white',
                  fontSize: '10px',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '0 3px'
                }}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
            {showNotifications && (
              <>
                <div
                  style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 90 }}
                  onClick={() => setShowNotifications(false)}
                />
                <div style={{
                  position: 'absolute',
                  top: '48px',
                  right: 0,
                  width: '320px',
                  maxHeight: '400px',
                  overflowY: 'auto',
                  backgroundColor: 'white',
                  borderRadius: '12px',
                  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.15)',
                  padding: '12px 16px',
                  zIndex: 100
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontWeight: 600 }}>Notifications</span>
                    <button
                      onClick={handleMarkAllRead}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--primary)', fontSize: '12px', fontWeight: 600 }}
                    >
                      Mark all as read
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p style={{ fontSize: '13px', color: '#94a3b8', padding: '16px 0' }}>No notifications yet.</p>
                  ) : notifications.map(n => (
                    <div key={n._id} style={{ padding: '8px 0', borderBottom: '1px solid #e2e8f0', opacity: n.read ? 0.6 : 1 }}>
                      <div style={{ fontSize: '11px', color: '#94a3b8', textTransform: 'capitalize', marginBottom: '2px' }}>
                        {n.type ? n.type.replace('_', ' ') : 'system'}
                      </div>
                      <div style={{ fontSize: '13px', color: '#334155' }}>{n.message}</div>
                      <div style={{ fontSize: '11px', color: '#94a3b8', marginTop: '4px' }}>
                        {new Date(n.createdAt).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
            <Link to="/profile">
              <img 
                src="https://lh3.googleusercontent.com/aida-public/AB6AXuANav_ojuZlGuGVtMWnXF7VLlvKTC24GhNI7ayKl87OjEYVSQ5_jqnaQOnTvIbJSGUnx3P2Rjb9yupypI8GqIW2djW5-WwVmH0QKgCix7l6_HTw_GZX630NZeizGy5cLaV37NvWXQyyns9IDfP5JhO8l2V-MMoHr3aZu1xGJyjBpK0IOn5am-yMLqK9QGddWXin4bQCGTJhz8x6aTH0XfoMMaEyfMcLxwgsOoouQQoK5-jrFapP4WPamqtjwM8kABjDacPwGxr0b0o" 
                alt="User" 
                className="user-avatar"
                style={{ cursor: 'pointer' }}
              />
            </Link>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="dash-content">
          <div className="max-container">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};

export default MainLayout;
