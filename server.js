const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const Admin = require('./models/Admin');
const Policy = require('./models/Policy');
const Claim = require('./models/Claim');
const PolicyRequest = require('./models/PolicyRequest');
const Payment = require('./models/Payment');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const PDFDocument = require('pdfkit');
const fs = require('fs');

const app = express();
const PORT = 5000;

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir);
}

// Multer setup
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Invalid file type'));
    }
  }
});

// Middleware
app.use(express.json());
app.use(cors({
  origin: ['http://localhost:4200'],
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true
}));

app.use(session({
  secret: 'your-session-secret',
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ 
    mongoUrl: 'mongodb://127.0.0.1:27017/vehicle_insurance',
    collectionName: 'sessions'
  }),
  cookie: { secure: false, httpOnly: true, maxAge: 24 * 60 * 60 * 1000 }
}));

// Session debugging middleware
app.use((req, res, next) => {
  console.log('Session Middleware:', {
    sessionID: req.sessionID,
    cookies: req.cookies,
    session: req.session,
    user: req.session.user,
    admin: req.session.admin,
    headers: req.headers
  });
  req.sessionStore.get(req.sessionID, (err, session) => {
    if (err) {
      console.error('MongoStore get error:', err);
    }
    console.log('Session store check:', { sessionID: req.sessionID, storedSession: session });
    next();
  });
});

// Serve uploaded files (documents and reports)
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// MongoDB Connection
mongoose.connect('mongodb://127.0.0.1:27017/vehicle_insurance')
  .then(() => console.log('MongoDB Connected'))
  .catch(err => console.log('MongoDB Connection Error:', err));

// Bill Schema and Model
const billSchema = new mongoose.Schema({
  billId: { type: String, required: true, unique: true },
  username: { type: String, required: true },
  policyNumber: { type: String, required: true },
  amount: { type: Number, required: true },
  paymentMethod: { type: String, required: true },
  date: { type: Date, default: Date.now }
});
const Bill = mongoose.model('Bill', billSchema);

// No-cache middleware
const noCache = (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
};

// Helper function to generate a PDF report for a claim
const generateClaimReport = async (claim) => {
  return new Promise((resolve, reject) => {
    const reportPath = path.join(__dirname, 'uploads', `claim-report-${claim._id}.pdf`);
    const doc = new PDFDocument();
    const stream = fs.createWriteStream(reportPath);

    doc.pipe(stream);

    doc.fontSize(16).text('Claim Report', { align: 'center' });
    doc.moveDown();
    doc.fontSize(12).text(`Claim ID: ${claim._id}`);
    doc.text(`Policy Number: ${claim.policyNumber}`);
    doc.text(`Incident Date: ${claim.incidentDate.toISOString().split('T')[0]}`);
    doc.text(`Description: ${claim.description}`);
    doc.text(`Status: ${claim.status}`);
    doc.text(`Refund Amount: $${claim.refund}`);
    doc.moveDown();
    doc.text('Generated on: ' + new Date().toISOString().split('T')[0], { align: 'right' });

    doc.end();

    stream.on('finish', () => {
      const reportUrl = `http://localhost:5000/uploads/claim-report-${claim._id}.pdf`;
      resolve(reportUrl);
    });

    stream.on('error', (err) => {
      reject(err);
    });
  });
};

// Serve HTML files
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'Home.html')));
app.get('/Login.html', (req, res) => res.sendFile(path.join(__dirname, 'public', 'Login.html')));
app.get('/adminlogin.html', (req, res) => res.sendFile(path.join(__dirname, 'public', 'adminlogin.html')));
app.get('/Signup.html', (req, res) => res.sendFile(path.join(__dirname, 'public', 'Signup.html')));

// Signup Route
app.post('/signup', upload.single('profilePic'), async (req, res) => {
  try {
    const { fullName, email, phone, address, vehicleMakeModel, vehicleVIN, yearOfManufacture, username, password, dob, license } = req.body;
    if (!fullName || !email || !password || !username || !dob || !license) {
      return res.status(400).json({ message: "Required fields must be filled!" });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const profilePhoto = req.file ? {
      data: req.file.buffer,
      contentType: req.file.mimetype
    } : null;
    const newUser = new User({
      fullName, email, phone: phone || '', address: address || '',
      vehicleMakeModel: vehicleMakeModel || '', vehicleVIN: vehicleVIN || '',
      yearOfManufacture: yearOfManufacture || '', username, password: hashedPassword,
      role: 'user', dob: dob ? new Date(dob) : null, license, profilePhoto
    });
    await newUser.save();
    res.json({ message: "Signup successful!" });
  } catch (error) {
    console.error('Signup Error:', error);
    if (error.code === 11000) {
      if (error.keyPattern.email) return res.status(400).json({ message: "Email already exists!" });
      if (error.keyPattern.username) return res.status(400).json({ message: "Username already exists!" });
    }
    res.status(500).json({ message: "Something went wrong!" });
  }
});

// Login Route
app.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ message: 'Username and password are required!' });

    const user = await User.findOne({ username });
    if (!user) return res.status(400).json({ message: 'Invalid credentials!' });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ message: 'Invalid credentials!' });

    req.session.user = { username: user.username, type: 'user' };
    req.session.isDashboardActive = true;
    req.session.save((err) => {
      if (err) {
        console.error('Session save error during login:', err);
        return res.status(500).json({ message: 'Failed to save session' });
      }
      console.log('Login session:', req.session, 'SessionID:', req.sessionID);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ message: 'Login successful!', username: user.username });
    });
  } catch (error) {
    console.error('Login Error:', error);
    res.status(500).json({ message: 'Something went wrong!' });
  }
});

// Admin Login
app.post('/admin-login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) return res.status(400).json({ message: 'Username and password are required' });

    const admin = await Admin.findOne({ username });
    if (!admin) return res.status(401).json({ message: 'Invalid username or password' });

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) return res.status(401).json({ message: 'Invalid username or password' });

    req.session.admin = { username: admin.username, type: 'admin' };
    req.session.isAdminDashboardActive = true;
    req.session.save((err) => {
      if (err) {
        console.error('Session save error during admin login:', err);
        return res.status(500).json({ message: 'Failed to save session' });
      }
      console.log('Admin login session:', req.session, 'SessionID:', req.sessionID);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ message: 'Admin login successful!', username: admin.username });
    });
  } catch (error) {
    console.error('Admin Login Error:', error);
    res.status(500).json({ message: 'Something went wrong!' });
  }
});

// Middleware to check user session
const checkUserSession = (req, res, next) => {
  console.log('Check User Session:', req.session, 'SessionID:', req.sessionID);
  if (!req.session.user || req.session.user.type !== 'user') {
    return res.status(401).json({ message: 'Unauthorized: Please log in as a user' });
  }
  next();
};

// Middleware to check admin session
const checkAdminSession = (req, res, next) => {
  console.log('Check Admin Session:', {
    sessionID: req.sessionID,
    session: req.session,
    admin: req.session.admin
  });
  if (!req.session.admin || req.session.admin.type !== 'admin') {
    return res.status(401).json({ message: 'Unauthorized: Please log in as an admin' });
  }
  next();
};

// Authentication Middleware
const ensureAuthenticated = (req, res, next) => {
  console.log('Ensure Authenticated:', req.session);
  if (req.session.user && req.session.isDashboardActive) {
    return next();
  }
  res.status(401).json({ message: 'Unauthorized', redirect: '/login' });
};

const ensureAdminAuthenticated = (req, res, next) => {
  console.log('Ensure Admin Authenticated:', req.session);
  if (req.session.admin && req.session.isAdminDashboardActive) {
    return next();
  }
  res.status(401).json({ message: 'Unauthorized', redirect: '/admin-login' });
};

// Check Session
app.get('/check-session', noCache, (req, res) => {
  console.log('Check session:', {
    sessionID: req.sessionID,
    session: req.session,
    cookies: req.cookies,
    user: req.session.user,
    admin: req.session.admin,
    isDashboardActive: req.session.isDashboardActive,
    isAdminDashboardActive: req.session.isAdminDashboardActive
  });
  if (req.session.user && req.session.isDashboardActive) {
    return res.json({ isAuthenticated: true, type: 'user', username: req.session.user.username });
  }
  if (req.session.admin && req.session.isAdminDashboardActive) {
    return res.json({ isAuthenticated: true, type: 'admin', username: req.session.admin.username });
  }
  res.json({ isAuthenticated: false, type: null });
});

// Dashboard Routes
app.get('/user-dashboard', noCache, ensureAuthenticated, async (req, res) => {
  try {
    const { username } = req.query;
    if (!username) return res.status(400).json({ message: 'Username is required' });

    if (username !== req.session.user.username) {
      return res.status(403).json({ message: 'Unauthorized: Username mismatch' });
    }

    const user = await User.findOne({ username }).select('-password').lean();
    if (!user) return res.status(404).json({ message: 'User not found' });

    const policies = await Policy.find({ username }).lean();
    const policyNumbers = policies.map(policy => policy.policyNumber);
    const claims = await Claim.find({ policyNumber: { $in: policyNumbers } }).lean();

    res.json({ user, policies, claims });
  } catch (error) {
    console.error('User Dashboard Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

app.get('/admin-dashboard', noCache, ensureAdminAuthenticated, async (req, res) => {
  try {
    const policies = await Policy.find().lean();
    const claims = await Claim.find().lean();
    const users = await User.find({}, 'username fullName email').lean();

    res.json({ policies, claims, users });
  } catch (error) {
    console.error('Admin Dashboard Error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Logout Route
app.post('/logout', noCache, (req, res) => {
  console.log('Logout session before destroy:', req.session, 'SessionID:', req.sessionID);
  req.session.destroy((err) => {
    if (err) {
      console.error('Logout Error:', err);
      return res.status(500).json({ message: 'Logout failed' });
    }
    res.clearCookie('connect.sid');
    res.setHeader('Cache-Control', 'no-store');
    console.log('Logout successful, session destroyed');
    res.json({ message: 'Logout successful', redirect: '/login' });
  });
});

// Invalidate Dashboard
app.post('/invalidate-dashboard', noCache, (req, res) => {
  console.log('Invalidate Dashboard session before destroy:', req.session, 'SessionID:', req.sessionID);
  if (req.session) {
    if (req.session.user) req.session.isDashboardActive = false;
    if (req.session.admin) req.session.isAdminDashboardActive = false;
    req.session.destroy((err) => {
      if (err) {
        console.error('Invalidate Dashboard Error:', err);
        return res.status(500).json({ message: 'Failed to invalidate dashboard' });
      }
      res.clearCookie('connect.sid');
      console.log('Dashboard invalidated, session destroyed');
      res.json({ message: 'Dashboard invalidated' });
    });
  } else {
    res.json({ message: 'No session to invalidate' });
  }
});

// Get Available Policies
app.get('/available-policies', async (req, res) => {
  try {
    const availablePolicies = [
      { policyType: 'Comprehensive', coverageAmount: 50000, premiumAmount: 1200 },
      { policyType: 'Third Party', coverageAmount: 20000, premiumAmount: 600 },
      { policyType: 'Collision', coverageAmount: 30000, premiumAmount: 900 }
    ];
    res.json({ policies: availablePolicies });
  } catch (error) {
    console.error('Available Policies Error:', error);
    res.status(500).json({ message: 'Error fetching available policies' });
  }
});

app.post('/submit-claim', checkUserSession, upload.array('documents', 5), async (req, res) => {
  try {
    const { policyNumber, incidentDate, description } = req.body;
    const username = req.session.user.username;

    console.log('Submit Claim Request:', { policyNumber, incidentDate, description, username, files: req.files?.map(f => f.originalname) });

    if (!policyNumber || !incidentDate || !description || !username) {
      console.log('Validation failed: Missing required fields');
      return res.status(400).json({ message: 'All fields are required' });
    }

    // Validate incidentDate
    const parsedIncidentDate = new Date(incidentDate);
    if (isNaN(parsedIncidentDate.getTime())) {
      console.log('Validation failed: Invalid incident date');
      return res.status(400).json({ message: 'Invalid incident date format. Use YYYY-MM-DD.' });
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (parsedIncidentDate > today) {
      console.log('Validation failed: Incident date in the future');
      return res.status(400).json({ message: 'Incident date cannot be in the future' });
    }

    const policy = await Policy.findOne({ policyNumber, username });
    if (!policy) {
      console.log('Policy not found');
      return res.status(404).json({ message: 'Policy not found' });
    }
    if (policy.status !== 'active') {
      console.log('Policy not active');
      return res.status(400).json({ message: 'Policy is not active' });
    }

    const existingClaim = await Claim.findOne({ policyNumber, status: 'accepted' });
    if (existingClaim) {
      console.log('Claim already accepted for this policy');
      return res.status(400).json({ message: 'A claim for this policy has already been accepted' });
    }

    const documents = req.files ? req.files.map(file => ({
      data: file.buffer,
      contentType: file.mimetype
    })) : [];

    const newClaim = new Claim({
      username,
      policyNumber,
      incidentDate: parsedIncidentDate,
      description,
      documents,
      status: 'pending'
    });

    console.log('Saving claim to MongoDB...');
    await newClaim.save();
    console.log('Claim submitted successfully:', newClaim);
    res.json({ message: 'Claim submitted successfully', claim: newClaim });
  } catch (error) {
    console.error('Submit Claim Error:', error);
    if (error.name === 'ValidationError') {
      const errors = Object.values(error.errors).map((err) => err.message);
      return res.status(400).json({ message: 'Validation error: ' + errors.join(', ') });
    }
    res.status(500).json({ message: 'Failed to submit claim', error: error.message });
  }
});

// Get Claim Documents
app.get('/claims/:claimId/documents/:docIndex', async (req, res) => {
  try {
    const { claimId, docIndex } = req.params;
    const claim = await Claim.findById(claimId);
    const docIndexNum = parseInt(docIndex, 10);
    if (!claim || !claim.documents[docIndexNum]) {
      return res.status(404).json({ message: 'Document not found' });
    }
    res.set('Content-Type', claim.documents[docIndexNum].contentType);
    res.send(claim.documents[docIndexNum].data);
  } catch (error) {
    console.error('Get Claim Document Error:', error);
    res.status(500).json({ message: 'Failed to load document' });
  }
});

// Serve Claim Report
app.get('/claims/:claimId/report', async (req, res) => {
  try {
    const { claimId } = req.params;
    const claim = await Claim.findById(claimId);
    if (!claim || !claim.reportUrl) {
      return res.status(404).json({ message: 'Report not found' });
    }
    const reportPath = path.join(__dirname, 'uploads', `claim-report-${claimId}.pdf`);
    if (!fs.existsSync(reportPath)) {
      return res.status(404).json({ message: 'Report file not found' });
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=claim-report-${claimId}.pdf`);
    fs.createReadStream(reportPath).pipe(res);
  } catch (error) {
    console.error('Get Claim Report Error:', error);
    res.status(500).json({ message: 'Failed to load report' });
  }
});

// Request Policy
app.post('/policy-requests', checkUserSession, async (req, res) => {
  try {
    const { username, policyType, coverageAmount, premiumAmount, startDate, endDate, paymentMethod } = req.body;
    if (!username || !policyType || !coverageAmount || !premiumAmount || !startDate || !endDate || !paymentMethod) {
      return res.status(400).json({ message: 'All fields are required' });
    }
    if (username !== req.session.user.username) {
      return res.status(403).json({ message: 'Unauthorized: Username mismatch' });
    }

    const user = await User.findOne({ username });
    if (!user) return res.status(404).json({ message: 'User not found' });

    const newRequest = new PolicyRequest({
      username,
      policyType,
      coverageAmount: Number(coverageAmount),
      premiumAmount: Number(premiumAmount),
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      paymentMethod,
      status: 'Pending'
    });

    await newRequest.save();
    res.status(201).json({ message: 'Policy request submitted successfully' });
  } catch (error) {
    console.error('Policy Request Error:', error);
    res.status(500).json({ message: 'Failed to submit policy request' });
  }
});

// Process Payment
app.post('/payment', checkUserSession, async (req, res) => {
  try {
    const { username, policyNumber, amount, paymentMethod } = req.body;
    if (!username || !policyNumber || !amount || !paymentMethod) {
      return res.status(400).json({ message: 'All fields are required' });
    }
    if (username !== req.session.user.username) {
      return res.status(403).json({ message: 'Unauthorized: Username mismatch' });
    }

    const policy = await Policy.findOne({ policyNumber, username });
    if (!policy) return res.status(404).json({ message: 'Policy not found' });

    const newPayment = new Payment({
      username,
      policyNumber,
      amount: Number(amount),
      paymentMethod, // Save the payment method
      date: new Date(),
      status: 'completed'
    });

    await newPayment.save();

    // Automatically generate a bill after successful payment
    const billId = `BILL-${Date.now()}`;
    const newBill = new Bill({
      billId,
      username,
      policyNumber,
      amount: Number(amount),
      paymentMethod: paymentMethod || 'Unknown',
      date: new Date()
    });

    await newBill.save();

    res.json({ message: 'Payment processed successfully', paymentId: newPayment._id });
  } catch (error) {
    console.error('Payment Error:', error);
    res.status(500).json({ message: 'Failed to process payment' });
  }
});

// Get Payment History
app.get('/payment-history/:username', async (req, res) => {
  try {
    const { username } = req.params;

    if (req.session.user && req.session.user.username !== username) {
      return res.status(403).json({ message: 'Unauthorized: Cannot access payment history of another user' });
    }
    if (!req.session.user && !req.session.admin) {
      return res.status(401).json({ message: 'Unauthorized: Please log in' });
    }

    const payments = await Payment.find({ username }).sort({ date: -1 });
    res.json({ payments });
  } catch (error) {
    console.error('Payment History Error:', error);
    res.status(500).json({ message: 'Failed to load payment history' });
  }
});

// Get Bills
app.get('/bills', checkUserSession, async (req, res) => {
  try {
    const username = req.session.user.username;
    const bills = await Bill.find({ username });
    res.json({ bills });
  } catch (error) {
    console.error('Get Bills Error:', error);
    res.status(500).json({ message: 'Failed to load bills' });
  }
});

// Download Bill as PDF
app.get('/bills/:billId/download', checkUserSession, async (req, res) => {
  try {
    const { billId } = req.params;
    const username = req.session.user.username;

    const bill = await Bill.findOne({ billId, username });
    if (!bill) {
      return res.status(404).json({ message: 'Bill not found' });
    }

    const doc = new PDFDocument();
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=bill-${billId}.pdf`);
    doc.pipe(res);

    doc.fontSize(20).text('Vehicle Insurance Bill', { align: 'center' });
    doc.moveDown();
    doc.fontSize(14).text(`Bill ID: ${bill.billId}`);
    doc.text(`Username: ${bill.username}`);
    doc.text(`Policy Number: ${bill.policyNumber}`);
    doc.text(`Amount: $${bill.amount}`);
    doc.text(`Payment Method: ${bill.paymentMethod}`);
    doc.text(`Date: ${bill.date.toLocaleString()}`);
    doc.moveDown();
    doc.text('Thank you for your payment!', { align: 'center' });

    doc.end();
  } catch (error) {
    console.error('Download Bill Error:', error);
    res.status(500).json({ message: 'Failed to download bill' });
  }
});

// Generate Bill (Admin)
app.post('/generate-bill', checkAdminSession, async (req, res) => {
  try {
    const { username, policyNumber, amount, paymentMethod } = req.body;
    if (!username || !policyNumber || !amount || !paymentMethod) {
      return res.status(400).json({ message: 'All fields are required' });
    }

    const policy = await Policy.findOne({ policyNumber, username });
    if (!policy) return res.status(404).json({ message: 'Policy not found' });

    const billId = `BILL-${Date.now()}`;
    const newBill = new Bill({
      billId,
      username,
      policyNumber,
      amount: Number(amount),
      paymentMethod,
      date: new Date()
    });

    await newBill.save();

    // Create a corresponding Payment document to keep history consistent
    const newPayment = new Payment({
      username,
      policyNumber,
      amount: Number(amount),
      paymentMethod,
      date: new Date(),
      status: 'completed'
    });

    await newPayment.save();

    res.json({ message: 'Bill generated successfully' });
  } catch (error) {
    console.error('Generate Bill Error:', error);
    res.status(500).json({ message: 'Failed to generate bill' });
  }
});

// Get Users (Admin)
app.get('/users', checkAdminSession, async (req, res) => {
  try {
    const users = await User.find({}, 'username fullName email').lean();
    res.json({ users });
  } catch (error) {
    console.error('Get Users Error:', error);
    res.status(500).json({ message: 'Failed to load users' });
  }
});

// Get Policies (Admin)
/*app.get('/policies', checkAdminSession, async (req, res) => {
  try {
    const policies = await Policy.find({policyType}).lean();
    res.json({ policies });
  } catch (error) {
    console.error('Get Policies Error:', error);
    res.status(500).json({ message: 'Failed to load policies' });
  }
});*/

app.get('/policies', checkAdminSession, async (req, res) => {
  try {
    const { policyType } = req.query;
    const policies = await Policy.find(policyType ? { policyType } : {}).lean();
    res.json({ policies });
  } catch (error) {
    console.error('Get Policies Error:', error);
    res.status(500).json({ message: 'Failed to load policies' });
  }
});


// Add Policy (Admin)
app.post('/policies', checkAdminSession, async (req, res) => {
  try {
    const { policyType, coverageAmount, startDate, endDate, premiumAmount, paymentMethod, username } = req.body;
    if (!username || !policyType || !coverageAmount || !premiumAmount || !startDate || !endDate || !paymentMethod) {
      return res.status(400).json({ message: 'All fields are required' });
    }

    const user = await User.findOne({ username });
    if (!user) return res.status(404).json({ message: 'User not found' });

    const policyNumber = `POL-${Date.now()}`;
    const newPolicy = new Policy({
      policyNumber,
      policyType,
      coverageAmount: Number(coverageAmount),
      premiumAmount: Number(premiumAmount),
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      paymentMethod,
      status: 'active',
      username
    });

    await newPolicy.save();
    res.status(201).json({ message: 'Policy added successfully' });
  } catch (error) {
    console.error('Add Policy Error:', error);
    res.status(500).json({ message: 'Failed to add policy' });
  }
});

// Get Policy Requests (Admin)
app.get('/policy-requests', checkAdminSession, async (req, res) => {
  try {
    const policyRequests = await PolicyRequest.find();
    res.json({ policyRequests });
  } catch (error) {
    console.error('Get Policy Requests Error:', error);
    res.status(500).json({ message: 'Failed to load policy requests' });
  }
});

// Approve Policy Request (Admin)
app.put('/policy-requests/:id/approve', checkAdminSession, async (req, res) => {
  try {
    const requestId = req.params.id;
    const policyRequest = await PolicyRequest.findById(requestId);
    if (!policyRequest) {
      return res.status(404).json({ message: 'Policy request not found' });
    }

    if (policyRequest.status !== 'Pending') {
      return res.status(400).json({ message: 'Policy request already processed' });
    }

    const user = await User.findOne({ username: policyRequest.username });
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const policyNumber = `POL-${Date.now()}`;
    const newPolicy = new Policy({
      policyNumber,
      policyType: policyRequest.policyType,
      coverageAmount: policyRequest.coverageAmount,
      premiumAmount: policyRequest.premiumAmount,
      startDate: policyRequest.startDate,
      endDate: policyRequest.endDate,
      paymentMethod: policyRequest.paymentMethod,
      status: 'active',
      username: policyRequest.username
    });

    await newPolicy.save();
    policyRequest.status = 'Approved';
    await policyRequest.save();

    res.json({ message: 'Policy request approved and policy created' });
  } catch (error) {
    console.error('Approve Policy Request Error:', error);
    res.status(500).json({ message: 'Failed to approve policy request' });
  }
});

// Reject Policy Request (Admin)
app.put('/policy-requests/:id/reject', checkAdminSession, async (req, res) => {
  try {
    const requestId = req.params.id;
    const policyRequest = await PolicyRequest.findById(requestId);
    if (!policyRequest) {
      return res.status(404).json({ message: 'Policy request not found' });
    }

    if (policyRequest.status !== 'Pending') {
      return res.status(400).json({ message: 'Policy request already processed' });
    }

    policyRequest.status = 'Rejected';
    await policyRequest.save();

    res.json({ message: 'Policy request rejected' });
  } catch (error) {
    console.error('Reject Policy Request Error:', error);
    res.status(500).json({ message: 'Failed to reject policy request' });
  }
});

// Get Claims (Admin)
app.get('/claims', checkAdminSession, async (req, res) => {
  try {
    const claims = await Claim.find().lean();
    const policies = await Policy.find({ policyNumber: { $in: claims.map(c => c.policyNumber) } }).lean();
    const claimsWithUser = claims.map(claim => {
      const policy = policies.find(p => p.policyNumber === claim.policyNumber);
      return { ...claim, user: policy?.username };
    });
    res.json({ claims: claimsWithUser });
  } catch (error) {
    console.error('Get Claims Error:', error);
    res.status(500).json({ message: 'Failed to load claims' });
  }
});

// Accept Claim (Admin)
app.post('/accept-claim', checkAdminSession, async (req, res) => {
  try {
    const { claimId } = req.body;
    if (!claimId) return res.status(400).json({ message: 'Claim ID is required' });

    const claim = await Claim.findById(claimId);
    if (!claim) return res.status(404).json({ message: 'Claim not found' });

    if (claim.status !== 'pending') {
      return res.status(400).json({ message: 'Claim has already been processed' });
    }

    const policy = await Policy.findOne({ policyNumber: claim.policyNumber });
    if (!policy) return res.status(404).json({ message: 'Associated policy not found' });

    const totalPaid = (await Payment.find({ username: policy.username, policyNumber: policy.policyNumber })).reduce((sum, p) => sum + p.amount, 0);
    const coverageAmount = policy.coverageAmount;
    let refund = 0;
    if (totalPaid < coverageAmount) {
      refund = totalPaid - 1000;
      if (refund < 0) refund = 0;
    } else if (totalPaid > coverageAmount) {
      refund = totalPaid;
    }

    claim.status = 'accepted';
    claim.refund = refund;

    const reportUrl = await generateClaimReport(claim);
    claim.reportUrl = reportUrl;

    await claim.save();

    policy.status = 'discarded';
    await policy.save();

    res.json({ message: 'Claim accepted successfully, policy discarded', refund, reportUrl });
  } catch (error) {
    console.error('Accept Claim Error:', error);
    res.status(500).json({ message: 'Failed to accept claim' });
  }
});

// Reject Claim (Admin)
app.post('/reject-claim', checkAdminSession, async (req, res) => {
  try {
    const { claimId } = req.body;
    if (!claimId) return res.status(400).json({ message: 'Claim ID is required' });

    const claim = await Claim.findById(claimId);
    if (!claim) return res.status(404).json({ message: 'Claim not found' });

    if (claim.status !== 'pending') {
      return res.status(400).json({ message: 'Claim has already been processed' });
    }

    claim.status = 'rejected';
    await claim.save();

    res.json({ message: 'Claim rejected successfully', claim });
  } catch (error) {
    console.error('Reject Claim Error:', error);
    res.status(500).json({ message: 'Failed to reject claim' });
  }
});

// Get Profile Photo
app.get('/users/:username/profile-photo', async (req, res) => {
  try {
    const { username } = req.params;
    const user = await User.findOne({ username });
    if (!user || !user.profilePhoto || !user.profilePhoto.data) {
      return res.status(404).json({ message: 'Profile photo not found' });
    }
    res.set('Content-Type', user.profilePhoto.contentType);
    res.send(user.profilePhoto.data);
  } catch (error) {
    console.error('Get Profile Photo Error:', error);
    res.status(500).json({ message: 'Failed to load profile photo' });
  }
});

// Start Server
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});