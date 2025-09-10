const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const claimSchema = new Schema({
  username: { type: String, required: true }, // Add username field
  policyNumber: { type: String, required: true },
  incidentDate: { type: Date, required: true },
  description: { type: String, required: true },
  documents: [{ // Store documents as objects with data and contentType
    data: { type: Buffer, required: true },
    contentType: { type: String, required: true }
  }],
  status: { 
    type: String, 
    enum: ['pending', 'accepted', 'rejected'], 
    default: 'pending' 
  },
  refund: { 
    type: Number, 
    default: 0
  },
  reportUrl: { 
    type: String, 
    default: null
  },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model('Claim', claimSchema);