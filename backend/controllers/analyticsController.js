const Issue = require('../models/Issue');

// @desc    Get analytics for dashboard
// @route   GET /api/analytics
// @access  Public
const getAnalytics = async (req, res) => {
  try {
    const { lat, lng, dist, category } = req.query;

    // Same filters as GET /api/issues so every screen reports the same totals
    const categoryFilter = category && category !== 'All' ? { category } : null;
    const categoryMatchStages = categoryFilter ? [{ $match: categoryFilter }] : [];

    let totalIssues, resolvedIssues, categoryStats, statusStats;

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
      const totalResult = await Issue.aggregate([geoNearStage, ...categoryMatchStages, { $count: 'total' }]);
      totalIssues = totalResult.length > 0 ? totalResult[0].total : 0;

      // Count resolved using aggregation + $match + $count
      const resolvedResult = await Issue.aggregate([
        geoNearStage,
        { $match: { status: 'resolved', ...(categoryFilter || {}) } },
        { $count: 'total' }
      ]);
      resolvedIssues = resolvedResult.length > 0 ? resolvedResult[0].total : 0;

      // Category distribution
      categoryStats = await Issue.aggregate([
        geoNearStage,
        ...categoryMatchStages,
        { $group: { _id: '$category', count: { $sum: 1 } } }
      ]);

      // Status distribution
      statusStats = await Issue.aggregate([
        geoNearStage,
        ...categoryMatchStages,
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]);

    } else {
      // No geo filter — use simple countDocuments (no $near, so safe)
      totalIssues = await Issue.countDocuments(categoryFilter || {});
      resolvedIssues = await Issue.countDocuments({ status: 'resolved', ...(categoryFilter || {}) });

      categoryStats = await Issue.aggregate([
        ...categoryMatchStages,
        { $group: { _id: '$category', count: { $sum: 1 } } }
      ]);

      statusStats = await Issue.aggregate([
        ...categoryMatchStages,
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]);
    }

    // Heatmap data — must cover the same area and category as the numbers above
    const heatmapData = await Issue.find({
      ...(lat && lng ? {
        location: {
          $near: {
            $geometry: { type: 'Point', coordinates: [parseFloat(lng), parseFloat(lat)] },
            $maxDistance: parseFloat(dist) || 15000
          }
        }
      } : {}),
      ...(categoryFilter || {})
    }, 'location title status category');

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
