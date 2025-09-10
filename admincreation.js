const mongoose = require('mongoose');
   const bcrypt = require('bcryptjs');
   const Admin = require('./models/Admin');

   mongoose.connect('mongodb://127.0.0.1:27017/vehicle_insurance')
     .then(async () => {
       console.log('MongoDB Connected');
       const username = 'root';
       const password = 'root123';
       const hashedPassword = await bcrypt.hash(password, 10);
       const admin = new Admin({
         username,
         password: hashedPassword,
         role: 'admin'
       });
       await admin.save();
       console.log(`Admin created: ${username}`);
       mongoose.disconnect();
     })
     .catch(err => console.error('MongoDB Connection Error:', err));