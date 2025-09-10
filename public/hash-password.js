const bcrypt = require('bcryptjs');

const password = "admin123"; // Your desired admin password
bcrypt.hash(password, 10, (err, hash) => {
    if (err) {
        console.error(err);
    } else {
        console.log("Hashed Password:", hash);
    }
});