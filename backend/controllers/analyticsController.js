const Issue = require('../models/Issue');
const CATEGORIES = ['Pothole', 'Garbage', 'Streetlight', 'Drainage', 'Parks', 'Road Damage'];

// @desc    Get analytics for dashboard
// @route   GET /api/analytics
// @access  Public
const getAnalytics = async (req, res) => {
  try {
    const { lat, lng, dist, category } = req.query;

    if (category && category !== 'All' && !CATEGORIES.includes(category)) {
      return res.status(400).json({ message: 'Invalid category' });
    }

    // Applied to every KPI and to the heatmap so both describe the same set of issues
    const issueFilter = {};
    if (category && category !== 'All') {
      issueFilter.category = category;
    }

    let totalIssues, resolvedIssues, categoryStats, statusStats, heatmapData;

    if (lat && lng) {
      // When geo params are present, use $geoNear aggregation pipeline
      // because $near is NOT allowed inside countDocuments() or $match
      const geoNearStage = {
        $geoNear: {
          near: { type: 'Point', coordinates: [parseFloat(lng), parseFloat(lat)] },
          distanceField: 'dist.calculated',
          maxDistance: parseFloat(dist) || 15000,
          spherical: true
        }
      };

      // Count total using aggregation + $count
      const totalResult = await Issue.aggregate([geoNearStage, { $match: issueFilter }, { $count: 'total' }]);
      totalIssues = totalResult.length > 0 ? totalResult[0].total : 0;

      // Count resolved using aggregation + $match + $count
      const resolvedResult = await Issue.aggregate([
        geoNearStage,
        { $match: { ...issueFilter, status: 'resolved' } },
        { $count: 'total' }
      ]);
      resolvedIssues = resolvedResult.length > 0 ? resolvedResult[0].total : 0;

      // Category distribution
      categoryStats = await Issue.aggregate([
        geoNearStage,
        { $match: issueFilter },
        { $group: { _id: '$category', count: { $sum: 1 } } }
      ]);

      // Status distribution
      statusStats = await Issue.aggregate([
        geoNearStage,
        { $match: issueFilter },
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]);

      // Heatmap data — same area and category as the KPIs above
      heatmapData = await Issue.find({
        ...issueFilter,
        location: {
          $near: {
            $geometry: { type: 'Point', coordinates: [parseFloat(lng), parseFloat(lat)] },
            $maxDistance: parseFloat(dist) || 15000
          }
        }
      }, 'location title status category');

    } else {
      // No geo filter — use simple countDocuments (no $near, so safe)
      totalIssues = await Issue.countDocuments(issueFilter);
      resolvedIssues = await Issue.countDocuments({ ...issueFilter, status: 'resolved' });

      categoryStats = await Issue.aggregate([
        { $match: issueFilter },
        { $group: { _id: '$category', count: { $sum: 1 } } }
      ]);

      statusStats = await Issue.aggregate([
        { $match: issueFilter },
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]);

      heatmapData = await Issue.find(issueFilter, 'location title status category');
    }

    res.json({
      summary: {
        totalIssues,
        resolvedIssues,
        resolutionRate: totalIssues > 0 ? (resolvedIssues / totalIssues) * 100 : 0
      },
      categoryStats,
      statusStats,
      heatmapData
    });
  } catch (error) {
    console.error('Analytics error:', error.message);
    res.status(500).json({ message: error.message });
  }
};

module.exports = { getAnalytics };
