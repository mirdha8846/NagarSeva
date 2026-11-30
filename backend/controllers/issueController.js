const Issue = require('../models/Issue');
const { awardPoints, createNotification } = require('../services/gamificationService');

// @desc    Create a new issue
// @route   POST /api/issues
// @access  Private (Citizen)
const createIssue = async (req, res) => {
  try {
    const { title, description, category, longitude, latitude } = req.body;

    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);

    if (!title || !description || !category) {
      return res.status(400).json({ message: 'Title, description, and category are required.' });
    }

    if (isNaN(lat) || isNaN(lng)) {
      return res.status(400).json({ message: 'Valid GPS coordinates are required. Please allow location access.' });
    }

    const images = req.files ? req.files.map(file => `uploads/${file.filename}`) : [];

    const issue = new Issue({
      title,
      description,
      category,
      images,
      location: {
        type: 'Point',
        coordinates: [lng, lat]
      },
      userId: req.user._id
    });

    const createdIssue = await issue.save();

    try {
      await awardPoints(req.user._id, 'issue_report', createdIssue._id);
      await createNotification(req.user._id, `Your issue "${createdIssue.title}" has been reported successfully.`, 'system');
    } catch (error) {
      console.error('Issue reporting gamification error:', error);
    }

    res.status(201).json(createdIssue);
  } catch (error) {
    console.error('Create issue error:', error.message);
    res.status(500).json({ message: error.message });
  }
};

// @desc    Get all issues (can filter by location)
// @route   GET /api/issues
// @access  Public
const getIssues = async (req, res) => {
  const { lng, lat, dist, category, search, limit, userId } = req.query;

  let query = {};
  
  if (userId) {
    query.userId = userId;
  }

  // Define spatial query separately because countDocuments doesn't support $near
  let spatialQuery = {};
  if (lng && lat) {
    spatialQuery.location = {
      $near: {
        $geometry: {
          type: 'Point',
          coordinates: [parseFloat(lng), parseFloat(lat)]
        },
        $maxDistance: parseFloat(dist) || 50000 // default 50km
      }
    };
  }

  if (category && category !== 'All') {
    query.category = category;
  }

  if (search) {
    query.$or = [
      { title: { $regex: search, $options: 'i' } },
      { description: { $regex: search, $options: 'i' } }
    ];
  }

  // Combine for search but run count on non-spatial query to avoid error
  const issuesQuery = Issue.find({ ...query, ...spatialQuery })
    .populate('userId', 'name')
    .populate('statusUpdates.updatedBy', 'name role')
    .sort({ createdAt: -1 });
  
  if (limit) {
    issuesQuery.limit(parseInt(limit));
  }

  const issues = await issuesQuery;
  const total = await Issue.countDocuments(query); // Count approximately without geo-spatial to avoid crash

  let userVotesMap = {};
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    const token = req.headers.authorization.split(' ')[1];
    try {
      const jwt = require('jsonwebtoken');
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'secret');
      const Vote = require('../models/Vote');
      const userVotes = await Vote.find({ userId: decoded.id, issueId: { $in: issues.map(i => i._id) } });
      userVotes.forEach(v => {
        userVotesMap[v.issueId.toString()] = v.type;
      });
    } catch (e) {
      console.error('Error verifying token for issues:', e);
    }
  }

  const issuesWithVotes = issues.map(issue => ({
    ...issue.toObject(),
    userVote: userVotesMap[issue._id.toString()] || null
  }));

  res.json({
    issues: issuesWithVotes,
    total,
    count: issues.length
  });
};

// @desc    Get issue by ID
// @route   GET /api/issues/:id
// @access  Public
const getIssueById = async (req, res) => {
  const issue = await Issue.findById(req.params.id)
    .populate('userId', 'name')
    .populate('statusUpdates.updatedBy', 'name role');

  if (issue) {
    res.json(issue);
  } else {
    res.status(404).json({ message: 'Issue not found' });
  }
};

// @desc    Update issue status
// @route   PATCH /api/issues/:id/status
// @access  Private (Admin/Authority)
const updateIssueStatus = async (req, res) => {
  const { status, progress, comment } = req.body;
  const issue = await Issue.findById(req.params.id);

  if (issue) {
    if (status) issue.status = status;
    if (progress !== undefined) issue.progress = progress;
    
    // Add to timeline
    issue.statusUpdates.push({
      status: status || issue.status,
      comment: comment || `Status updated to ${status || issue.status}`,
      updatedBy: req.user._id
    });

    // Automatically set status to resolved if progress is 100
    if (issue.progress === 100) issue.status = 'resolved';
    // Automatically set status to in_progress if progress > 0 and < 100
    if (issue.progress > 0 && issue.progress < 100) issue.status = 'in_progress';

    const updatedIssue = await issue.save();

    try {
      await createNotification(issue.userId, `Your issue "${issue.title}" has been updated to ${issue.status}. ${comment || ''}`, 'issue_update');
    } catch (error) {
      console.error('Issue status notification error:', error);
    }

    res.json(updatedIssue);
  } else {
    res.status(404).json({ message: 'Issue not found' });
  }
};

module.exports = { createIssue, getIssues, getIssueById, updateIssueStatus };
