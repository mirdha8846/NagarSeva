const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Mail transport is optional: install nodemailer and set the SMTP_* variables to
// deliver reset links by email. Without it the reset flow is non-functional in
// production (only logged) and the token is returned by the API outside production.
let nodemailer = null;
try {
  // eslint-disable-next-line global-require, import/no-unresolved
  nodemailer = require('nodemailer');
} catch (error) {
  nodemailer = null;
}

// Password reset delivery
// -----------------------
// Reset links are emailed when a mail transport is available: `nodemailer` is
// loaded opportunistically (it is not a hard dependency of this service) and the
// transport is built from SMTP_HOST / SMTP_PORT / SMTP_USER / SMTP_PASS, with
// MAIL_FROM for the sender and APP_BASE_URL for the host in the link.
// If no transport is configured the link is written to the application log at
// error level and, outside production, returned in the API response as
// `resetToken`; setting RESET_TOKEN_IN_RESPONSE=true exposes it in production too
// (for pilots without SMTP). This is a known production limitation: without SMTP
// credentials, emailed reset is non-functional and users must be handled via the
// logged link or the manual token path.
const RESET_LINK_TTL_MINUTES = 15;

const buildResetTransporter = () => {
  if (!nodemailer) return null;
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST) return null;
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT) || 587,
    secure: Number(SMTP_PORT) === 465,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined
  });
};

const buildResetLink = (token) => {
  const baseUrl = process.env.APP_BASE_URL || process.env.CLIENT_URL || 'http://localhost:5173';
  return `${baseUrl.replace(/\/$/, '')}/reset-password/${token}`;
};

const sendResetEmail = async (user, token) => {
  const transporter = buildResetTransporter();
  const resetLink = buildResetLink(token);
  if (!transporter) {
    // No delivery channel: make the operator-facing log actionable instead of silent.
    console.error(
      `[password-reset] No mail transport configured (set SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS). ` +
        `Reset link for ${user.email}: ${resetLink}`
    );
    return;
  }
  try {
    await transporter.sendMail({
      from: process.env.MAIL_FROM || 'NagarSeva <no-reply@nagarseva.local>',
      to: user.email,
      subject: 'Reset your NagarSeva password',
      text: `Open this link within ${RESET_LINK_TTL_MINUTES} minutes to reset your password: ${resetLink}`,
      html: `<p>Open this link within ${RESET_LINK_TTL_MINUTES} minutes to reset your password:</p><p><a href="${resetLink}">${resetLink}</a></p>`
    });
  } catch (error) {
    console.error(`[password-reset] Email delivery failed (${error.message}); link: ${resetLink}`);
  }
};

const loginAttempts = new Map();
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

const PASSWORD_POLICY_MESSAGE =
  'Password must be at least 8 characters long and contain at least one letter and one digit';

const isPasswordValid = (password) =>
  typeof password === 'string' &&
  password.length >= 8 &&
  /[a-zA-Z]/.test(password) &&
  /[0-9]/.test(password);

const loginKeys = (email, req) => {
  const keys = [];
  if (email) keys.push(`email:${String(email).toLowerCase()}`);
  if (req.ip) keys.push(`ip:${req.ip}`);
  return keys;
};

const isThrottled = (keys) => {
  const now = Date.now();
  return keys.some((key) => {
    const entry = loginAttempts.get(key);
    if (!entry) return false;
    if (now - entry.firstAttempt > LOGIN_WINDOW_MS) {
      loginAttempts.delete(key);
      return false;
    }
    return entry.count >= MAX_LOGIN_ATTEMPTS;
  });
};

const recordFailedAttempt = (keys) => {
  const now = Date.now();
  keys.forEach((key) => {
    const entry = loginAttempts.get(key);
    if (!entry || now - entry.firstAttempt > LOGIN_WINDOW_MS) {
      loginAttempts.set(key, { count: 1, firstAttempt: now });
    } else {
      entry.count += 1;
    }
  });
};

const clearLoginAttempts = (keys) => {
  keys.forEach((key) => loginAttempts.delete(key));
};

const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: '2h'
  });
};

// @desc    Register a new user
// @route   POST /api/auth/signup
// @access  Public
const registerUser = async (req, res) => {
  const { name, email, password } = req.body;

  if (!isPasswordValid(password)) {
    return res.status(400).json({ message: PASSWORD_POLICY_MESSAGE });
  }

  const userExists = await User.findOne({ email });

  if (userExists) {
    return res.status(400).json({ message: 'User already exists' });
  }

  const user = await User.create({
    name,
    email,
    password,
    role: 'citizen'
  });

  if (user) {
    res.status(201).json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      token: generateToken(user._id)
    });
  } else {
    res.status(400).json({ message: 'Invalid user data' });
  }
};

// @desc    Auth user & get token
// @route   POST /api/auth/login
// @access  Public
const authUser = async (req, res) => {
  const { email, password } = req.body;
  const keys = loginKeys(email, req);

  if (isThrottled(keys)) {
    return res.status(429).json({ message: 'Too many login attempts, please try again later' });
  }

  const user = await User.findOne({ email });

  if (user && (await user.matchPassword(password))) {
    clearLoginAttempts(keys);
    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      token: generateToken(user._id)
    });
  } else {
    recordFailedAttempt(keys);
    res.status(401).json({ message: 'Invalid email or password' });
  }
};

// @desc    Get user profile
// @route   GET /api/auth/me
// @access  Private
const getMe = async (req, res) => {
  const user = await User.findById(req.user._id);

  if (user) {
    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      points: user.points,
      badges: user.badges,
      bio: user.bio,
      phone: user.phone,
      avatar: user.avatar,
      createdAt: user.createdAt
    });
  } else {
    res.status(404).json({ message: 'User not found' });
  }
};

// @desc    Get all authority members
// @route   GET /api/auth/authority
// @access  Private
const getAuthorityMembers = async (req, res) => {
  const authorities = await User.find({ role: 'authority' }).select('name ward role');
  res.json(authorities);
};

// @desc    Get all users
// @route   GET /api/auth/users
// @access  Private (Admin)
const getUsers = async (req, res) => {
  const users = await User.find({}).select('-password');
  res.json(users);
};

// @desc    Update user role
// @route   PUT /api/auth/users/:id/role
// @access  Private (Admin)
const updateUserRole = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (user) {
      // Ensure the role is lowercase to match the enum ['citizen', 'admin', 'authority']
      const newRole = req.body.role?.toLowerCase();

      if (!['citizen', 'admin', 'authority'].includes(newRole)) {
        return res.status(400).json({ message: 'Invalid role type' });
      }

      if (req.params.id === req.user._id.toString()) {
        return res.status(400).json({ message: 'You cannot change your own role' });
      }

      if (newRole !== 'admin' && user.role === 'admin') {
        const adminCount = await User.countDocuments({ role: 'admin' });
        if (adminCount === 1) {
          return res.status(400).json({ message: 'Cannot demote the last remaining admin' });
        }
      }

      user.role = newRole;
      const updatedUser = await user.save();
      res.json({
        _id: updatedUser._id,
        name: updatedUser.name,
        email: updatedUser.email,
        role: updatedUser.role
      });
    } else {
      res.status(404).json({ message: 'User not found' });
    }
  } catch (error) {
    console.error('Update role error:', error.message);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Update user profile
// @route   PUT /api/auth/profile
// @access  Private
const updateUserProfile = async (req, res) => {
  const user = await User.findById(req.user._id);

  if (user) {
    user.name = req.body.name || user.name;
    user.bio = req.body.bio || user.bio;
    user.phone = req.body.phone || user.phone;

    if (req.body.password) {
      user.password = req.body.password;
    }

    const updatedUser = await user.save();

    res.json({
      _id: updatedUser._id,
      name: updatedUser.name,
      email: updatedUser.email,
      role: updatedUser.role,
      bio: updatedUser.bio,
      phone: updatedUser.phone,
      token: generateToken(updatedUser._id)
    });
  } else {
    res.status(404).json({ message: 'User not found' });
  }
};

// @desc    Request a password reset link
// @route   POST /api/auth/forgot-password
// @access  Public
const forgotPassword = async (req, res) => {
  const { email } = req.body;
  const genericMessage = 'If an account with that email exists, a reset link has been sent';
  let resetToken;

  try {
    const user = email ? await User.findOne({ email }) : null;

    if (user) {
      resetToken = crypto.randomBytes(32).toString('hex');
      user.resetPasswordToken = resetToken;
      user.resetPasswordExpires = new Date(Date.now() + RESET_LINK_TTL_MINUTES * 60 * 1000);
      await user.save();
      await sendResetEmail(user, resetToken);
    }
  } catch (error) {
    console.error('Forgot password error:', error.message);
  }

  const payload = { message: genericMessage };
  // Escape hatch for deployments without SMTP/email (see the Password reset delivery
  // note above): enabled by default outside production, opt-in via env in production.
  const exposeToken =
    process.env.NODE_ENV !== 'production' || process.env.RESET_TOKEN_IN_RESPONSE === 'true';
  if (exposeToken) {
    payload.resetToken = resetToken || null;
  }

  res.status(202).json(payload);
};

// @desc    Reset password using a reset token
// @route   POST /api/auth/reset-password
// @access  Public
const resetPassword = async (req, res) => {
  const { token, password } = req.body;

  const user = token ? await User.findOne({ resetPasswordToken: token }) : null;

  if (!user || !user.resetPasswordExpires || user.resetPasswordExpires.getTime() < Date.now()) {
    return res.status(400).json({ message: 'Invalid or expired reset token' });
  }

  if (!isPasswordValid(password)) {
    return res.status(400).json({ message: PASSWORD_POLICY_MESSAGE });
  }

  user.password = password;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpires = undefined;
  await user.save();

  res.status(200).json({ message: 'Password reset successful' });
};

module.exports = {
  registerUser,
  authUser,
  getMe,
  getAuthorityMembers,
  getUsers,
  updateUserRole,
  updateUserProfile,
  forgotPassword,
  resetPassword
};
