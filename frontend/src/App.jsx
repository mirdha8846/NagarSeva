import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Link } from 'react-router-dom';
import LoginPage from './pages/Login/LoginPage';
import RegisterPage from './pages/Register/RegisterPage';
import ResetPasswordPage from './pages/ResetPassword/ResetPasswordPage';
import DashboardPage from './pages/Dashboard/DashboardPage';
import CommunityFeedPage from './pages/CommunityFeed/CommunityFeedPage';
import ReportIssuePage from './pages/ReportIssue/ReportIssuePage';
import GovernmentProjectsPage from './pages/GovernmentProjects/GovernmentProjectsPage';
import CivicAuthorityPage from './pages/CivicAuthority/CivicAuthorityPage';
import AuthorityDashboardPage from './pages/AuthorityDashboard/AuthorityDashboardPage';
import UserProfilePage from './pages/UserProfile/UserProfilePage';
import WardAnalyticsPage from './pages/WardAnalytics/WardAnalyticsPage';
import MainLayout from './components/Layout/MainLayout';
import ProtectedRoute from './components/ProtectedRoute';
import { useAuth } from './context/AuthContext';
import './App.css';

const AdminRoute = ({ children }) => {
  const { user } = useAuth();

  if (user?.role !== 'admin' && user?.role !== 'authority') {
    return (
      <div style={{ padding: '48px 24px', textAlign: 'center' }}>
        <h2 style={{ fontSize: '24px', fontWeight: 700, marginBottom: '8px' }}>Not authorized</h2>
        <p style={{ color: 'var(--on-surface-variant, #555)', marginBottom: '16px' }}>
          You do not have permission to view the authority portal.
        </p>
        <Link to="/dashboard">Return to your dashboard</Link>
      </div>
    );
  }

  return children;
};

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
        
        {/* Main App Layout Routes (Protected) */}
        <Route element={<ProtectedRoute />}>
          <Route element={<MainLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/community" element={<CommunityFeedPage />} />
            <Route path="/projects" element={<GovernmentProjectsPage />} />
            <Route path="/authority" element={<CivicAuthorityPage />} />
            <Route path="/authority-portal" element={<AdminRoute><AuthorityDashboardPage /></AdminRoute>} />
            <Route path="/profile" element={<UserProfilePage />} />
            <Route path="/analytics" element={<WardAnalyticsPage />} />
          </Route>
          
          {/* Solo Routes (No Sidebar, Protected) */}
          <Route path="/report-issue" element={<ReportIssuePage />} />
        </Route>

        <Route path="/" element={<Navigate to="/login" replace />} />
      </Routes>
    </Router>
  );
}

export default App;
