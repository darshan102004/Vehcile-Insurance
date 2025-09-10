const mongoose = require('mongoose');

const PolicySchema = new mongoose.Schema({
    policyNumber: { type: String, required: true, unique: true },
    policyType: String,
    coverageAmount: Number,
    premiumAmount: Number,
    startDate: Date,
    endDate: Date,
    status: { type: String, default: 'active' },
    username: String,
  });

module.exports = mongoose.model('Policy', PolicySchema);