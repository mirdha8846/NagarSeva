import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import apiClient from '../../api/apiClient';
import './ResetPasswordPage.css';

const ResetPasswordPage = () => {
  const { token } = useParams();
  const [devToken, setDevToken] = useState(null);
  const activeToken = token || devToken;
  const mode = activeToken ? 'reset' : 'request';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [requested, setRequested] = useState(false);
  const [resetDone, setResetDone] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequest = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await apiClient.post('/auth/forgot-password', { email });
      setRequested(true);
      // Without a mail transport the API returns the token so the reset step stays usable.
      if (data.resetToken) {
        setDevToken(data.resetToken);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send recovery link');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await apiClient.post('/auth/reset-password', { token: activeToken, password });
      setResetDone(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="reset-container">
      {/* Brand Anchor */}
      <div className="reset-brand">
        <span className="reset-brand-text">NagarSeva</span>
      </div>

      {/* Recovery Card */}
      <main className="reset-card">
        {/* Header Section */}
        <header className="reset-header">
          <h1 className="reset-title">Reset Password</h1>
          <p className="reset-subtitle">
            {mode === 'reset'
              ? 'Choose a new password for your account.'
              : 'Enter your registered email address. We will send you instructions to securely reset your password.'}
          </p>
        </header>

        {/* Form & Messaging Section */}
        <div className="reset-content">
          {/* Success State Banner */}
          {requested && (
            <div className="success-banner">
              <span className="material-symbols-outlined success-icon" style={{ fontVariationSettings: "'FILL' 1" }}>
                check_circle
              </span>
              <div className="success-info">
                <span className="success-title">RECOVERY LINK DISPATCHED</span>
                <span className="success-text">
                  If an account matches the provided address, a secure link has been sent to your inbox. It will expire in 15 minutes.
                </span>
              </div>
            </div>
          )}

          {resetDone && (
            <div className="success-banner">
              <span className="material-symbols-outlined success-icon" style={{ fontVariationSettings: "'FILL' 1" }}>
                check_circle
              </span>
              <div className="success-info">
                <span className="success-title">PASSWORD UPDATED</span>
                <span className="success-text">
                  Your password has been reset. You can now sign in with your new password.
                </span>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="error-alert" style={{ color: 'var(--error)', backgroundColor: 'var(--error-container)', padding: '12px', borderRadius: '4px', fontSize: '14px' }}>
              {error}
            </div>
          )}

          {mode === 'request' ? (
            <form className="login-form" onSubmit={handleRequest}>
              <div className="form-group">
                <label className="form-label" htmlFor="email_input">Registered Email</label>
                <div className="input-wrapper">
                  <span className="material-symbols-outlined input-icon" style={{ fontSize: '20px' }}>
                    mail
                  </span>
                  <input
                    type="email"
                    id="email_input"
                    className="login-input"
                    placeholder="citizen@example.gov.uk"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>
              </div>

              <button type="submit" className="login-button" disabled={loading} style={{ height: '44px', marginTop: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                {loading ? 'Sending...' : 'Send Recovery Link'}
                <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>arrow_forward</span>
              </button>
            </form>
          ) : resetDone ? null : (
            <form className="login-form" onSubmit={handleReset}>
              <div className="form-group">
                <label className="form-label" htmlFor="new_password">New Password</label>
                <div className="input-wrapper">
                  <span className="material-symbols-outlined input-icon" style={{ fontSize: '20px' }}>
                    lock
                  </span>
                  <input
                    type="password"
                    id="new_password"
                    className="login-input"
                    placeholder="••••••••"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>
                <p className="password-hint">Must be at least 8 characters long and contain at least one letter and one digit.</p>
              </div>

              <button type="submit" className="login-button" disabled={loading} style={{ height: '44px', marginTop: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                {loading ? 'Saving...' : 'Set New Password'}
                <span className="material-symbols-outlined" style={{ fontSize: '18px' }}>arrow_forward</span>
              </button>
            </form>
          )}

          {/* Navigation Back */}
          <div className="reset-footer-nav">
            <Link to="/login" className="back-to-login">
              <span className="material-symbols-outlined" style={{ fontSize: '16px' }}>keyboard_backspace</span>
              Return to Login
            </Link>
          </div>
        </div>
      </main>

      {/* Footer Trust Anchor */}
      <div className="trust-anchor">
        <span className="trust-text">
          <span className="material-symbols-outlined" style={{ fontSize: '14px' }}>lock</span>
          Secure Civic Portal
        </span>
      </div>
    </div>
  );
};

export default ResetPasswordPage;
