const Issue = require('../models/Issue');

const CATEGORIES = ['Pothole', 'Garbage', 'Streetlight', 'Drainage', 'Parks', 'Road Damage'];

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
  const { lng, lat, dist, category, search, sort, userId } = req.query;

  const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const pageSize = Math.min(Math.max(parseInt(req.query.pageSize, 10) || 50, 1), 100);

  if (category && category !== 'All' && !CATEGORIES.includes(category)) {
    return res.status(400).json({ message: 'Invalid category' });
  }

  let query = {};

  if (userId) {
    query.userId = userId;
  }

  if (category && category !== 'All') {
    query.category = category;
  }

  if (search) {
    let searchRegex;
    try {
      searchRegex = new RegExp(search, 'i');
    } catch (e) {
      return res.status(400).json({ message: 'Invalid search query' });
    }
    query.$or = [
      { title: searchRegex },
      { description: searchRegex }
    ];
  }

  // $near is only allowed in find(), so the count uses the equivalent $geoWithin
  // with the same radius to stay consistent with the list.
  let spatialQuery = {};
  let spatialCountQuery = {};
  if (lng && lat) {
    const maxDistance = parseFloat(dist) || 50000; // default 50km
    spatialQuery.location = {
      $near: {
        $geometry: {
          type: 'Point',
          coordinates: [parseFloat(lng), parseFloat(lat)]
        },
        $maxDistance: maxDistance
      }
    };
    spatialCountQuery.location = {
      $geoWithin: {
        $centerSphere: [[parseFloat(lng), parseFloat(lat)], maxDistance / 6378100]
      }
    };
  }

  const sortOrder = sort === 'votes' ? { votesCount: -1, createdAt: -1 } : { createdAt: -1 };

  const issuesQuery = Issue.find({ ...query, ...spatialQuery })
    .populate('userId', 'name')
    .populate('statusUpdates.updatedBy', 'name role')
    .sort(sortOrder)
    .skip((page - 1) * pageSize)
    .limit(pageSize);

  const issues = await issuesQuery;
  const total = await Issue.countDocuments({ ...query, ...spatialCountQuery });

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
