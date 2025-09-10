const mongoose = require('mongoose');

const policyRequestSchema = new mongoose.Schema({
  username: { type: String, required: true },
  policyType: { type: String, required: true },
  coverageAmount: { type: Number, required: true },
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  premiumAmount: { type: Number, required: true },
  paymentMethod: { type: String, required: true },
  status: { type: String, default: 'Pending', enum: ['Pending', 'Approved', 'Rejected'] },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('PolicyRequest', policyRequestSchema);