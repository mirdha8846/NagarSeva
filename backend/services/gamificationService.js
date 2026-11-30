const Notification = require('../models/Notification');
const User = require('../models/User');
const PointAward = require('../models/PointAward');

const POINTS = {
  issue_report: 10,
  vote: 5,
  petition_sign: 3,
  petition_milestone: 20
};

const awardPoints = async (userId, actionType, subjectId) => {
  try {
    const amount = POINTS[actionType];
    if (!userId || !subjectId || !amount) return;

    const result = await PointAward.findOneAndUpdate(
      { userId, actionType, subjectId },
      { $setOnInsert: { userId, actionType, subjectId } },
      { upsert: true, new: true, setDefaultsOnInsert: true, includeResultMetadata: true }
    );

    const inserted = Boolean(result && result.lastErrorObject && !result.lastErrorObject.updatedExisting);
    if (!inserted) return; // already awarded for this action and subject

    const user = await User.findById(userId);
    if (!user) return;

    user.points = (user.points || 0) + amount;

    if (user.points >= 1000 && !user.badges.includes('gold')) {
      user.badges.push('gold');
    } else if (user.points >= 500 && !user.badges.includes('silver')) {
      user.badges.push('silver');
    }

    await user.save();
  } catch (error) {
    console.error('awardPoints error:', error.message || error);
  }
};

const createNotification = async (userId, message, type = 'system') => {
  try {
    if (!userId) return;
    await Notification.create({ userId, message, type });
  } catch (error) {
    console.error('createNotification error:', error.message || error);
  }
};

module.exports = { awardPoints, createNotification };
