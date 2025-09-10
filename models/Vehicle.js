const mongoose = require('mongoose');

const VehicleSchema = new mongoose.Schema({
    make: String,
    model: String,
    year: Number,
    vin: { type: String, unique: true },
    license: String,
    color: String,
    mileage: Number,
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
});

module.exports = mongoose.model('Vehicle', VehicleSchema);