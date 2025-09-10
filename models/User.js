const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    fullName: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    phone: { type: String, default: '' },
    address: { type: String, default: '' },
    vehicleMakeModel: { type: String, default: '' },
    vehicleVIN: { type: String, default: '' },
    yearOfManufacture: { type: String, default: '' },
    username: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    role: { type: String, default: 'user' },
    dob: { type: Date, required: true },
    license: { type: String, required: true },
    profilePhoto: { data: Buffer, contentType: String}
});

module.exports = mongoose.model('User', userSchema);