const mongoose = require('mongoose');

const DocumentSchema = new mongoose.Schema({
    documentType: String,
    filePath: String
});

module.exports = mongoose.model('Document', DocumentSchema);