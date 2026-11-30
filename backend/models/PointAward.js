const mongoose = require('mongoose');

const pointAwardSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  actionType: {
    type: String,
    required: true
  },
  subjectId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  }
}, {
  timestamps: true
});

// One award per user per action on a given subject
pointAwardSchema.index({ userId: 1, actionType: 1, subjectId: 1 }, { unique: true });

module.exports = mongoose.model('PointAward', pointAwardSchema);
