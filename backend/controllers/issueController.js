const mongoose = require('mongoose');
const Issue = require('../models/Issue');
const CATEGORIES = ['Pothole', 'Garbage', 'Streetlight', 'Drainage', 'Parks', 'Road Damage'];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// A lone '(' or an unclosed '[' is not a usable search term, but paired ones are
const hasUnbalancedBrackets = (value) => {
  const pairs = { '(': ')', '[': ']', '{': '}' };
  const stack = [];
  for (const char of value) {
    if (pairs[char]) {
      stack.push(pairs[char]);
    } else if (char === ')' || char === ']' || char === '}') {
      if (stack.pop() !== char) return true;
    }
  }
  return stack.length > 0;
};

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
  const { lng, lat, dist, category, search, userId, sort } = req.query;

  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const pageSize = Math.min(Math.max(parseInt(req.query.pageSize, 10) || 20, 1), 100);

  if (category && category !== 'All' && !CATEGORIES.includes(category)) {
    return res.status(400).json({ message: 'Invalid category' });
  }

  if (search && hasUnbalancedBrackets(search)) {
    return res.status(400).json({ message: 'Invalid search query' });
  }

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
    const safeSearch = escapeRegex(search);
    query.$or = [
      { title: { $regex: safeSearch, $options: 'i' } },
      { description: { $regex: safeSearch, $options: 'i' } }
    ];
  }

  const sortQuery = sort === 'most_supported'
    ? { votesCount: -1, createdAt: -1 }
    : { createdAt: -1 };

  const issuesQuery = Issue.find({ ...query, ...spatialQuery })
    .populate('userId', 'name')
    .populate('statusUpdates.updatedBy', 'name role')
    .sort(sortQuery)
    .skip((page - 1) * pageSize)
    .limit(pageSize);

  const issues = await issuesQuery;

  let total;
  if (spatialQuery.location) {
    // $near is only valid as the leading $geoNear stage, so the geo-aware count runs as an aggregation
    const match = { ...query };
    if (userId && mongoose.Types.ObjectId.isValid(userId)) {
      match.userId = new mongoose.Types.ObjectId(userId);
    }
    const totalResult = await Issue.aggregate([
      {
        $geoNear: {
          near: spatialQuery.location.$near.$geometry,
          distanceField: 'dist.calculated',
          maxDistance: spatialQuery.location.$near.$maxDistance,
          spherical: true
        }
      },
      { $match: match },
      { $count: 'total' }
    ]);
    total = totalResult.length > 0 ? totalResult[0].total : 0;
  } else {
    total = await Issue.countDocuments(query);
  }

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
    count: issues.length,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize)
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
    res.json(updatedIssue);
  } else {
    res.status(404).json({ message: 'Issue not found' });
  }
};

module.exports = { createIssue, getIssues, getIssueById, updateIssueStatus };
