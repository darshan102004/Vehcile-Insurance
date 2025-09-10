

const mongoose = require('mongoose');

const paymentSchema = new mongoose.Schema({
  username: { type: String, required: true },
  policyNumber: { type: String, required: true },
  paymentMethod: { type: String, required: true }, // Add paymentMethod field
  amount: { type: Number, required: true },
  date: { type: Date, default: Date.now },
  status: { type: String, default: 'pending' }
});

module.exports = mongoose.model('Payment', paymentSchema);